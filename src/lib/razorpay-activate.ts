import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_MONTHS, isPlanTerm, minimumChargePaise } from "@/lib/plans";
import { sendPaymentAlertEmail, sendSubscriptionActiveEmail } from "@/lib/subscription-email";

/** The paid amount is below what this package can ever cost: never activate, never retry. */
export class AmountBelowMinimumError extends Error {
  constructor() {
    super("amount below minimum");
    this.name = "AmountBelowMinimumError";
  }
}

export type ActivationResult = {
  receiptId: number;
  receiptNumber: string;
  term: "6m" | "12m";
  kind: "new" | "renew" | "upgrade";
  amount: number;
  credit: number;
  periodStart: string;
  periodEnd: string;
  needsReview: boolean;
};

/**
 * Turns a paid Razorpay order into an active plan. Idempotent: the verify route, the webhook and the
 * reconcile check can all call it for the same payment; the database activates once and the
 * confirmation email is claimed with an UPDATE ... WHERE confirmation_emailed_at IS NULL, so it is
 * sent once. Throws if the database refuses (the caller decides what to tell the user).
 */
export async function activatePaidOrder(
  orderId: string,
  paymentId: string,
  amountPaise: number,
  locale?: "en" | "hi" | "mr",
): Promise<ActivationResult> {
  const admin = createAdminClient();

  const { data: ordered } = await admin
    .from("razorpay_orders")
    .select("plan_term")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (ordered && isPlanTerm(ordered.plan_term) && amountPaise < minimumChargePaise(ordered.plan_term)) {
    throw new AmountBelowMinimumError();
  }

  const { data: receiptId, error } = await admin.rpc("finalize_razorpay_order", {
    p_order_id: orderId,
    p_payment_id: paymentId,
    p_amount_paise: amountPaise,
  });
  if (error || receiptId == null) throw new Error(error?.message ?? "finalize returned no receipt");

  const [{ data: order }, { data: pay }] = await Promise.all([
    admin
      .from("razorpay_orders")
      .select("store_id, user_id, plan_term, kind, credit_paise, status, locale")
      .eq("razorpay_order_id", orderId)
      .maybeSingle(),
    admin
      .from("subscription_payments")
      .select("receipt_number, amount, period_start, period_end, store_name")
      .eq("id", receiptId as number)
      .maybeSingle(),
  ]);
  if (!order || !pay) throw new Error("activated order not found");

  const term = isPlanTerm(order.plan_term) ? order.plan_term : "12m";
  const result: ActivationResult = {
    receiptId: receiptId as number,
    receiptNumber: pay.receipt_number,
    term,
    kind: (order.kind as ActivationResult["kind"]) ?? "new",
    amount: Number(pay.amount),
    credit: (order.credit_paise ?? 0) / 100,
    periodStart: String(pay.period_start).slice(0, 10),
    periodEnd: String(pay.period_end).slice(0, 10),
    needsReview: order.status === "needs_review",
  };

  // Claim the confirmation email: only the call that flips NULL -> now() sends it.
  const { data: claimed } = await admin
    .from("razorpay_orders")
    .update({ confirmation_emailed_at: new Date().toISOString() })
    .eq("razorpay_order_id", orderId)
    .is("confirmation_emailed_at", null)
    .select("id");

  const notify = async () => {
    let to: string | null = null;
    if (order.user_id) {
      const { data: user } = await admin.auth.admin.getUserById(order.user_id);
      to = user?.user?.email ?? null;
    }
    if (to) {
      await sendSubscriptionActiveEmail({
        to,
        locale: locale ?? (order.locale as "en" | "hi" | "mr" | null) ?? "en",
        storeName: pay.store_name,
        storeId: order.store_id,
        term,
        kind: result.kind,
        amount: result.amount,
        credit: result.credit,
        receiptNumber: result.receiptNumber,
        receiptId: result.receiptId,
        periodStart: result.periodStart,
        periodEnd: result.periodEnd,
        months: PLAN_MONTHS[term],
      });
    }
    await sendPaymentAlertEmail({
      storeName: pay.store_name,
      storeId: order.store_id,
      amount: result.amount,
      term,
      kind: result.kind,
      receiptNumber: result.receiptNumber,
      needsReview: result.needsReview,
    });
  };

  if (claimed && claimed.length > 0) {
    // After the response when we are inside a request (webhook, verify, reconcile); inline otherwise.
    try {
      after(notify);
    } catch {
      await notify();
    }
  }

  return result;
}
