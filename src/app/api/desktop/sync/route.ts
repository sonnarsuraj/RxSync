import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getAccountAccessBlock } from "@/lib/auth/account-access";

const SyncBillSchema = z.object({
  clientRequestId: z.string().uuid(),
  soldAt: z.string().datetime(),
  deviceId: z.string().uuid(),
  invoiceNo: z.string().trim().min(1).max(64),
  billedBy: z.string().uuid().nullable().optional(),
  customerId: z.number().int().nullable().optional(),
  discountAmount: z.number().min(0).default(0),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().min(0),
  cashPortion: z.number().positive().max(1e11).nullable().optional(),
  roundOff: z.boolean().optional(),
  prescriptionNote: z.string().trim().max(500).nullable().optional(),
  doctorName: z.string().trim().max(200).nullable().optional(),
  doctorRegNo: z.string().trim().max(100).nullable().optional(),
  items: z
    .array(
      z.object({
        medicine_id: z.number().int(),
        batch_id: z.number().int(),
        quantity: z.number().int().min(1),
        free_quantity: z.number().int().min(0).default(0),
        discount_percent: z.number().min(0).max(100).default(0),
        unit_price: z.number().positive().max(1e9).optional(),
      }),
    )
    .min(1),
});

// Only bad or not-allowed bill data is "refused" (the computer stops retrying and shows it).
// Plan lapses, sign-outs and server errors are retried: the customer already has the bill.
// Old bills (after a long closure) and credit over the limit are saved, never refused.
function isPermanentRejection(message: string): boolean {
  return /exceeds MRP|below cost|not found|not registered|not authorized|role not permitted|duplicate invoice|prescription note|customer must be selected|discount cannot|cash portion|invalid quantity|rate must be positive/i.test(
    message,
  );
}

export async function POST(request: Request) {
  const profile = await getCurrentProfile(true);
  if (!profile || !profile.is_active || !profile.store_id) {
    return NextResponse.json({ rejected: false, error: "Sign in required." }, { status: 401 });
  }

  const store = await getCurrentStore();
  if (!store || getAccountAccessBlock(store) !== null) {
    // Not a refusal: the bill is kept on the computer and sent once the plan is renewed.
    return NextResponse.json(
      { rejected: false, error: "Your store plan is not active." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ rejected: true, error: "Invalid bill data." }, { status: 400 });
  }

  const parsed = SyncBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ rejected: true, error: "Invalid bill fields." }, { status: 422 });
  }

  const d = parsed.data;
  const supabase = await createClient();

  // A bill can't be older than the computer that made it: a date before the computer was
  // registered means its clock was wrong (e.g. dead clock battery). Use the time it reached
  // us instead, so it never lands in an old (maybe already filed) GST month.
  const { data: device } = await supabase
    .from("desktop_devices")
    .select("created_at")
    .eq("id", d.deviceId)
    .eq("store_id", profile.store_id)
    .maybeSingle<{ created_at: string }>();
  if (device && Date.parse(d.soldAt) < Date.parse(device.created_at) - 60 * 60_000) {
    d.soldAt = new Date().toISOString();
  }

  const { data, error } = await supabase.rpc("create_offline_sale", {
    p_store_id: profile.store_id,
    p_client_request_id: d.clientRequestId,
    p_sold_at: d.soldAt,
    p_device_id: d.deviceId,
    p_invoice_no: d.invoiceNo,
    p_billed_by: d.billedBy ?? null,
    p_items: d.items,
    p_customer_id: d.customerId ?? null,
    p_discount_amount: d.discountAmount,
    p_payment_mode: d.paymentMode,
    p_amount_paid: d.amountPaid,
    p_prescription_note: d.prescriptionNote ?? null,
    p_doctor_name: d.doctorName ?? null,
    p_doctor_reg_no: d.doctorRegNo ?? null,
    p_cash_portion: d.cashPortion ?? null,
    p_round_cash: Boolean(d.roundOff),
  });

  if (error) {
    const rejected = isPermanentRejection(error.message ?? "");
    return NextResponse.json(
      { rejected, error: error.message || "Could not save bill on server." },
      { status: rejected ? 422 : 500 },
    );
  }

  await supabase
    .from("desktop_devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", d.deviceId)
    .eq("store_id", profile.store_id);

  return NextResponse.json(data);
}
