"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";

// Edit Bill: thin wrapper over public.edit_sale (migration
// 20261009161004_edit_sale_with_history.sql), which does the role/window/
// return checks, stock restore + re-deduct, GST/total recompute, Udhaar
// delta, revision history and audit row in one transaction.

const editSaleSchema = z.object({
  saleId: z.number().int(),
  // Raw sales.updated_at string as loaded (microsecond precision) — never
  // round-trip it through Date, or the optimistic-lock compare always fails.
  expectedUpdatedAt: z.string().min(1),
  items: z
    .array(
      z.object({
        saleItemId: z.number().int().nullable(),
        medicineId: z.number().int(),
        batchId: z.number().int(),
        quantity: z.number().int().min(1),
        freeQuantity: z.number().int().min(0),
        discountPercent: z.number().min(0).max(100),
        // Rate changed while editing; omitted = keep the line's price. edit_sale re-checks it (> 0, not above MRP).
        unitPrice: z.number().positive().max(1e9).optional(),
      }),
    )
    .min(1),
  discountAmount: z.number().min(0),
  amountPaid: z.number().min(0),
  reason: z.string().trim().min(1).max(300),
  prescriptionNote: z.string().trim().max(500).optional(),
});

export type EditSaleInput = z.infer<typeof editSaleSchema>;
export type EditSaleResult = { error?: string; revision?: number };

const ERROR_MATCHERS: [RegExp, string][] = [
  [/changed by someone else/, "staleBill"],
  [/sale has returns/, "saleHasReturns"],
  [/edit window/, "windowClosed"],
  [/before 16-Jul-2026/, "oldBill"],
  [/only a completed sale/, "notCompleted"],
  [/owner or pharmacist|not authorized/, "notAuthorized"],
  [/nothing changed/, "nothingChanged"],
  [/has expired/, "expiredBatch"],
  [/exceeds MRP/, "mrpExceeded"],
  [/rate must be a positive amount/, "invalidRate"],
  [/prescription note is required/, "prescriptionRequired"],
  [/credit limit/, "creditLimitExceeded"],
  [/customer must be selected/, "customerRequiredForCredit"],
  [/walk-in customer/, "refundRequired"],
  [/already collected/, "paidExceedsCollected"],
  [/insufficient stock/, "insufficientStock"],
  [/discount cannot exceed/, "discountExceedsTotal"],
  [/subscription is not active/, "storeInactive"],
  [/listed twice|sale item \d+ not found/, "staleBill"],
  [/^sale \d+ not found/, "saleNotFound"],
  [/(medicine|batch) \d+ not found/, "itemUnavailable"],
];

export async function editSale(input: EditSaleInput): Promise<EditSaleResult> {
  const parsed = editSaleSchema.safeParse(input);
  if (!parsed.success) {
    const reasonMissing = parsed.error.issues.some((issue) => issue.path[0] === "reason");
    return { error: reasonMissing ? "reasonRequired" : "invalidInput" };
  }
  const d = parsed.data;

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("edit_sale", {
    p_store_id: profile.store_id,
    p_sale_id: d.saleId,
    p_expected_updated_at: d.expectedUpdatedAt,
    p_items: d.items.map((item) => ({
      sale_item_id: item.saleItemId,
      medicine_id: item.medicineId,
      batch_id: item.batchId,
      quantity: item.quantity,
      free_quantity: item.freeQuantity,
      discount_percent: item.discountPercent,
      ...(item.unitPrice !== undefined ? { unit_price: Math.round(item.unitPrice * 100) / 100 } : {}),
    })),
    p_discount_amount: d.discountAmount,
    p_amount_paid: d.amountPaid,
    p_reason: d.reason,
    p_prescription_note: d.prescriptionNote || null,
  });

  if (error) {
    const match = ERROR_MATCHERS.find(([pattern]) => pattern.test(error.message));
    if (!match) reportUnmappedRpcError("edit_sale", error);
    return { error: match ? match[1] : "saveFailed" };
  }

  revalidatePath(`/dashboard/sales/${d.saleId}/invoice`);
  revalidatePath(`/dashboard/sales/${d.saleId}/edit`);
  revalidatePath("/dashboard/customers", "layout");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/gross-profit");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  return { revision: data as number };
}
