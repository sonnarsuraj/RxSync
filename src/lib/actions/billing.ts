"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";
import { startTrialClockOnFirstBill } from "@/lib/trial-first-bill";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";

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
        // Rate changed at the counter for this bill only; omitted = the medicine's price. create_sale re-checks it
        // (positive, not above the batch MRP), so this is only a first filter.
        unitPrice: z.number().positive().max(1e9).optional(),
      }),
    )
    .min(1),
  discountAmount: z.number().min(0),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().min(0),
  // Split payment: of what was paid by UPI, how much was actually taken in cash. Only valid with paymentMode "upi".
  cashPortion: z.number().positive().max(1e11).optional(),
  // Settle a cash bill to the nearest rupee (the database does the rounding and refuses it for any other mode).
  roundOff: z.boolean().optional(),
  prescriptionNote: z.string().trim().optional(),
  doctorName: z.string().trim().max(200).optional(),
  doctorRegNo: z.string().trim().max(100).optional(),
  // UPI transaction ID (UTR) / card approval code typed at the counter.
  paymentReference: z.string().trim().max(40).optional(),
  // One id per distinct bill attempt (see billing-client): a retry after a dropped connection
  // reuses it, so a sale that actually saved is returned instead of being created twice.
  requestId: z.string().uuid().optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CheckoutResult = { error?: string; saleId?: number; saleNumber?: string; actualTotal?: number };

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

  if (d.requestId) {
    const { data: existing } = await supabase
      .from("sales")
      .select("id, total, sale_number")
      .eq("store_id", Number(storeId))
      .eq("client_request_id", d.requestId)
      .maybeSingle();
    if (existing) {
      return { saleId: existing.id, saleNumber: existing.sale_number ?? undefined, actualTotal: existing.total };
    }
  }

  const { data, error } = await supabase.rpc("create_sale", {
    p_store_id: Number(storeId),
    p_items: d.items.map((i) => ({
      medicine_id: i.medicineId,
      batch_id: i.batchId,
      quantity: i.quantity,
      free_quantity: i.freeQuantity,
      mrp: i.mrp,
      discount_percent: i.discountPercent,
      ...(i.unitPrice !== undefined ? { unit_price: Math.round(i.unitPrice * 100) / 100 } : {}),
    })),
    p_customer_id: d.customerId || null,
    p_discount_amount: d.discountAmount,
    p_payment_mode: d.paymentMode,
    p_amount_paid: d.amountPaid,
    p_prescription_note: d.prescriptionNote || null,
    p_doctor_name: d.doctorName || null,
    p_doctor_reg_no: d.doctorRegNo || null,
    p_cash_portion: d.cashPortion ?? null,
    p_round_cash: d.roundOff ?? false,
    // Written in the same INSERT as the sale, behind a per-request lock: a retry that overlaps the first attempt
    // waits for it and gets that sale back. (The lookup above is only a fast path for a retry after it finished.)
    p_client_request_id: d.requestId ?? null,
  });

  if (error) {
    if (error.message.includes("cash portion")) return { error: "invalidSplit" };
    if (error.message.includes("has expired")) return { error: "expiredBatch" };
    if (error.message.includes("exceeds MRP")) return { error: "mrpExceeded" };
    if (error.message.includes("rate must be a positive amount")) return { error: "invalidRate" };
    if (error.message.includes("prescription note is required")) return { error: "prescriptionRequiredServer" };
    if (error.message.includes("credit limit")) return { error: "creditLimitExceeded" };
    if (error.message.includes("quantity must be positive")) return { error: "invalidQuantity" };
    if (error.message.includes("discount percent must be between")) return { error: "invalidDiscount" };
    if (error.message.includes("stock")) return { error: "insufficientStock" };
    if (error.message.includes("discount cannot exceed")) return { error: "discountExceedsTotal" };
    if (error.message.includes("customer must be selected")) return { error: "customerRequiredForCredit" };
    reportUnmappedRpcError("create_sale", error);
    return { error: "saleFailed" };
  }

  const saleId = data as number;

  // create_sale doesn't take the UPI/card reference; set it right after, scoped to the caller's own store (the store
  // id came from their profile above).
  if (d.paymentReference && (d.paymentMode === "upi" || d.paymentMode === "card")) {
    await createAdminClient()
      .from("sales")
      .update({ payment_reference: d.paymentReference })
      .eq("id", saleId)
      .eq("store_id", Number(storeId));
  }

  const { data: saleRow } = await supabase.from("sales").select("total, sale_number").eq("id", saleId).single();

  // A store's first bill starts its free-trial clock (14 days from the bill, never later than day 7). After the response,
  // so the counter never waits for it; it does nothing for paying stores or any later bill, and never throws.
  after(() => startTrialClockOnFirstBill(createAdminClient(), Number(storeId)));

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/reports");
  return { saleId, saleNumber: saleRow?.sale_number ?? undefined, actualTotal: saleRow?.total };
}

const updateSalePaymentSchema = z.object({
  saleId: z.number().int(),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().finite().min(0).max(1e11),
  customerId: z.number().int().nullable(),
  reason: z.string().trim().min(1).max(300),
  // Raw sales.updated_at as loaded — never round-trip through Date (µs precision).
  expectedUpdatedAt: z.string().min(1),
});

export type UpdateSalePaymentInput = z.infer<typeof updateSalePaymentSchema>;
export type UpdateSalePaymentResult = { error?: string };

export type SalePaymentContext = {
  saleNumber: string;
  total: number;
  amountPaid: number;
  paymentMode: "cash" | "card" | "upi" | "credit";
  customerId: number | null;
  customerName: string | null;
  hasReturns: boolean;
  updatedAt: string;
  canEdit: boolean;
};

// Edit Payment always works from the bill as it is NOW (Daily Collection's
// row data can be stale), and the save is rejected if it changed since.
export async function getSalePaymentContext(saleId: number): Promise<SalePaymentContext | null> {
  if (!Number.isInteger(saleId)) return null;
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;

  const supabase = await createClient();
  const [{ data: sale }, { count: returnCount }] = await Promise.all([
    supabase
      .from("sales")
      .select("sale_number, total, amount_paid, payment_mode, customer_id, updated_at, customers(name)")
      .eq("id", saleId)
      .eq("store_id", profile.store_id)
      .returns<
        {
          sale_number: string;
          total: number;
          amount_paid: number;
          payment_mode: SalePaymentContext["paymentMode"];
          customer_id: number | null;
          updated_at: string;
          customers: { name: string } | null;
        }[]
      >()
      .maybeSingle(),
    supabase.from("sale_returns").select("id", { count: "exact", head: true }).eq("sale_id", saleId),
  ]);
  if (!sale) return null;

  return {
    saleNumber: sale.sale_number,
    total: Number(sale.total),
    amountPaid: Number(sale.amount_paid),
    paymentMode: sale.payment_mode,
    customerId: sale.customer_id,
    customerName: sale.customers?.name ?? null,
    hasReturns: (returnCount ?? 0) > 0,
    updatedAt: sale.updated_at,
    canEdit: canEditInventory(profile.role),
  };
}

const PAYMENT_ERROR_MATCHERS: [RegExp, string][] = [
  [/changed by someone else/, "editPaymentStale"],
  [/owner or pharmacist|not authorized/, "editPaymentNotAuthorized"],
  [/reason is required/, "editPaymentReasonRequired"],
  [/more than the bill total/, "editPaymentAboveTotal"],
  [/credit bill must leave something owed/, "editPaymentCreditNeedsDue"],
  [/negative|valid amount/, "editPaymentInvalidInput"],
  [/nothing changed/, "editPaymentNothingChanged"],
  [/has returns/, "editPaymentHasReturns"],
  [/credit limit/, "creditLimitExceededError"],
  [/customer must be selected/, "customerRequiredForCredit"],
  [/completed sale/, "editPaymentCannotEditNonCompleted"],
  [/customer \d+ not found/, "editPaymentCustomerNotFound"],
  [/sale \d+ not found/, "editPaymentSaleNotFound"],
];

// Corrects a bill's payment mode / amount paid / customer and reconciles the
// customer's Udhaar via update_sale_payment (migration
// 20261009181809_harden_update_sale_payment.sql): owner/pharmacist only,
// reason required, 0 <= paid <= bill total, optimistic lock, history row.
// The RPC writes its own audit_logs row.
export async function updateSalePaymentMode(
  input: UpdateSalePaymentInput,
): Promise<UpdateSalePaymentResult> {
  const parsed = updateSalePaymentSchema.safeParse(input);
  if (!parsed.success) {
    const reasonMissing = parsed.error.issues.some((issue) => issue.path[0] === "reason");
    return { error: reasonMissing ? "editPaymentReasonRequired" : "editPaymentInvalidInput" };
  }
  const d = parsed.data;

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) return { error: "editPaymentNotAuthorized" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_sale_payment", {
    p_sale_id: d.saleId,
    p_store_id: profile.store_id,
    p_payment_mode: d.paymentMode,
    p_amount_paid: Math.round(d.amountPaid * 100) / 100,
    p_customer_id: d.customerId,
    p_reason: d.reason,
    p_expected_updated_at: d.expectedUpdatedAt,
  });

  if (error) {
    const match = PAYMENT_ERROR_MATCHERS.find(([pattern]) => pattern.test(error.message));
    if (!match) reportUnmappedRpcError("update_sale_payment", error);
    return { error: match ? match[1] : "editPaymentSaveFailed" };
  }

  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/customers", "layout");
  revalidatePath("/dashboard/reports");
  revalidatePath(`/dashboard/sales/${d.saleId}/invoice`);
  return {};
}
