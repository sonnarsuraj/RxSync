"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";

const checkoutSchema = z.object({
  customerId: z.number().int().nullable().optional(),
  items: z
    .array(
      z.object({
        medicineId: z.number().int(),
        batchId: z.number().int(),
        quantity: z.number().int().min(1),
        freeQuantity: z.number().int().min(0).default(0),
        mrp: z.number().min(0).default(0),
        discountPercent: z.number().min(0).max(100).default(0),
      }),
    )
    .min(1),
  discountAmount: z.number().min(0),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().min(0),
  prescriptionNote: z.string().trim().optional(),
  doctorName: z.string().trim().max(200).optional(),
  doctorRegNo: z.string().trim().max(100).optional(),
  // UPI transaction ID (UTR) / card approval code typed at the counter.
  paymentReference: z.string().trim().max(40).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CheckoutResult = { error?: string; saleId?: number; actualTotal?: number };

export async function checkout(input: CheckoutInput): Promise<CheckoutResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const d = parsed.data;

  const supabase = await createClient();
  // NOT supabase.rpc("current_store_id") — that function lives in the `private`
  // schema (see brain.md), which PostgREST never exposes; calling it here would
  // silently fail on every single checkout (verified against the live DB). Same
  // profiles lookup pattern used server-side elsewhere (lib/auth/get-profile.ts).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "saleFailed" };
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("store_id")
    .eq("id", user.id)
    .single();
  const storeId = profile?.store_id;
  if (profileErr || !storeId) return { error: "saleFailed" };

  const { data, error } = await supabase.rpc("create_sale", {
    p_store_id: Number(storeId),
    p_items: d.items.map((i) => ({
      medicine_id: i.medicineId,
      batch_id: i.batchId,
      quantity: i.quantity,
      free_quantity: i.freeQuantity,
      mrp: i.mrp,
      discount_percent: i.discountPercent,
    })),
    p_customer_id: d.customerId || null,
    p_discount_amount: d.discountAmount,
    p_payment_mode: d.paymentMode,
    p_amount_paid: d.amountPaid,
    p_prescription_note: d.prescriptionNote || null,
    p_doctor_name: d.doctorName || null,
    p_doctor_reg_no: d.doctorRegNo || null,
  });

  if (error) {
    if (error.message.includes("has expired")) return { error: "expiredBatch" };
    if (error.message.includes("exceeds MRP")) return { error: "mrpExceeded" };
    if (error.message.includes("prescription note is required")) return { error: "prescriptionRequiredServer" };
    if (error.message.includes("credit limit")) return { error: "creditLimitExceeded" };
    if (error.message.includes("quantity must be positive")) return { error: "invalidQuantity" };
    if (error.message.includes("discount percent must be between")) return { error: "invalidDiscount" };
    if (error.message.includes("stock")) return { error: "insufficientStock" };
    if (error.message.includes("discount cannot exceed")) return { error: "discountExceedsTotal" };
    if (error.message.includes("customer must be selected")) return { error: "customerRequiredForCredit" };
    return { error: "saleFailed" };
  }

  const saleId = data as number;

  // create_sale doesn't take a reference; set it right after, scoped to the
  // caller's own store (the store id came from their profile above).
  if (d.paymentReference && (d.paymentMode === "upi" || d.paymentMode === "card")) {
    await createAdminClient()
      .from("sales")
      .update({ payment_reference: d.paymentReference })
      .eq("id", saleId)
      .eq("store_id", Number(storeId));
  }

  const { data: saleRow } = await supabase.from("sales").select("total").eq("id", saleId).single();

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/reports");
  return { saleId, actualTotal: saleRow?.total };
}

const updateSalePaymentSchema = z.object({
  saleId: z.number().int(),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().min(0),
  customerId: z.number().int().nullable(),
});

export type UpdateSalePaymentInput = z.infer<typeof updateSalePaymentSchema>;
export type UpdateSalePaymentResult = { error?: string };

// Fixes a payment-mode mistake noticed after the fact (staff clicked cash
// instead of Udhaar, or vice versa) — corrects sales.payment_mode/
// amount_paid/customer_id and reconciles customer_credit_transactions via
// the update_sale_payment RPC, rather than leaving the customer's balance
// silently wrong. Scoped to any active staff of the store (same gate
// create_sale itself uses) since this corrects the exact same action they
// can already perform unrestricted.
export async function updateSalePaymentMode(
  input: UpdateSalePaymentInput,
): Promise<UpdateSalePaymentResult> {
  const parsed = updateSalePaymentSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const d = parsed.data;

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_sale_payment", {
    p_sale_id: d.saleId,
    p_store_id: profile.store_id,
    p_payment_mode: d.paymentMode,
    p_amount_paid: d.amountPaid,
    p_customer_id: d.customerId,
  });

  if (error) {
    if (error.message.includes("credit limit")) return { error: "creditLimitExceededError" };
    if (error.message.includes("customer must be selected")) return { error: "customerRequiredForCredit" };
    if (error.message.includes("completed sale")) return { error: "cannotEditNonCompletedSale" };
    // Must come before the generic "not found" check below — the RPC's own
    // customer-not-found exception ("customer % not found for this store")
    // also contains the substring "not found", and would otherwise match
    // that broader check first and wrongly claim the *sale* wasn't found.
    if (error.message.includes("customer") && error.message.includes("not found")) return { error: "customerNotFound" };
    if (error.message.includes("not found")) return { error: "saleNotFound" };
    return { error: "saveFailed" };
  }

  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "sale.payment_mode_updated",
    targetId: String(d.saleId),
    details: { paymentMode: d.paymentMode, amountPaid: d.amountPaid, customerId: d.customerId },
  });

  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/reports");
  revalidatePath(`/dashboard/sales/${d.saleId}/invoice`);
  return {};
}
