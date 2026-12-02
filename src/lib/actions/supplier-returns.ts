"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";

// Return to Supplier: one credit note (SRET-…) for any stock sent back to a supplier, with no original purchase
// needed. Everything (stock, credit note, supplier ledger) happens inside public.create_supplier_return
// (migration 20261202140000); this only validates the shape and maps errors to messages.

const REASONS = ["expired", "near_expiry", "non_moving", "damaged", "other"] as const;

const schema = z.object({
  supplierId: z.number().int().positive(),
  items: z
    .array(
      z.object({
        batchId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(100000),
        // Credit per unit; omitted = the batch's net cost + GST (worked out in the database).
        unitCredit: z.number().min(0).max(1e9).optional(),
        reason: z.enum(REASONS),
      }),
    )
    .min(1)
    .max(500),
  note: z.string().trim().max(300).optional(),
});

export type SupplierReturnInput = z.infer<typeof schema>;
export type SupplierReturnResult = { error?: string; id?: number };

const ERRORS: [RegExp, string][] = [
  [/insufficient stock/, "insufficientStock"],
  [/not authorized/, "notAllowed"],
  [/supplier \d+ not found/, "supplierNotFound"],
  [/batch \d+ not found/, "batchNotFound"],
  [/subscription is not active/, "storeInactive"],
  [/must be positive|zero or more|at least one item|too many lines|unknown return reason/, "invalidInput"],
];

export async function createSupplierReturn(input: SupplierReturnInput): Promise<SupplierReturnResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const editor = await requireInventoryEditor();
  if (!editor?.store_id) return { error: "notAllowed" };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_supplier_return", {
    p_store_id: editor.store_id,
    p_supplier_id: d.supplierId,
    p_items: d.items.map((i) => ({
      batch_id: i.batchId,
      quantity: i.quantity,
      reason: i.reason,
      ...(i.unitCredit !== undefined ? { unit_credit: Math.round(i.unitCredit * 100) / 100 } : {}),
    })),
    p_reason: d.note || null,
  });
  if (error) {
    const match = ERRORS.find(([re]) => re.test(error.message));
    if (!match) reportUnmappedRpcError("create_supplier_return", error);
    return { error: match ? match[1] : "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/suppliers", "layout");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/accounts/payables");
  revalidatePath("/dashboard");
  return { id: Number(data) };
}
