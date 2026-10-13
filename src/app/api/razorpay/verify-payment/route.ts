import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpay, isValidPaymentSignature } from "@/lib/razorpay";

const bodySchema = z.object({
  razorpay_order_id: z.string().min(1).max(64),
  razorpay_payment_id: z.string().min(1).max(64),
  razorpay_signature: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Missing payment details." }, { status: 400 });
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;

  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again." }, { status: 401 });

  // Signature mismatch: nothing is marked paid.
  if (!isValidPaymentSignature(orderId, paymentId, signature)) {
    return Response.json({ error: "Payment verification failed." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("razorpay_orders")
    .select("store_id, amount_paise")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  // Not our order, or another store's order.
  if (!order || order.store_id !== profile.store_id) {
    return Response.json({ error: "Order not found." }, { status: 404 });
  }

  // Signature proves order+payment belong together; ask Razorpay for the payment itself so the
  // amount/status are confirmed by them, and capture it if the account isn't set to auto-capture.
  const razorpay = getRazorpay();
  if (!razorpay) return Response.json({ error: "Online payments are not set up yet." }, { status: 503 });
  try {
    let payment = await razorpay.instance.payments.fetch(paymentId);
    if (payment.order_id !== orderId || Number(payment.amount) !== order.amount_paise) {
      return Response.json({ error: "Payment verification failed." }, { status: 400 });
    }
    if (payment.status === "authorized") {
      payment = await razorpay.instance.payments.capture(paymentId, order.amount_paise, "INR");
    }
    if (payment.status !== "captured") {
      return Response.json({ error: "Payment was not completed." }, { status: 400 });
    }
  } catch (error) {
    console.error("Razorpay payment check failed", error);
    // Money may have moved; the webhook will still finalize it, so say so rather than "failed".
    return Response.json(
      { error: "We could not confirm the payment yet. If money was deducted, your plan will activate automatically within a few minutes." },
      { status: 502 },
    );
  }

  const { data: paymentRowId, error } = await admin.rpc("finalize_razorpay_order", {
    p_order_id: orderId,
    p_payment_id: paymentId,
    p_amount_paise: order.amount_paise,
  });
  if (error) {
    console.error("finalize_razorpay_order failed", error);
    return Response.json(
      { error: "Payment received but could not be activated yet. It will be retried automatically; contact support if it does not appear." },
      { status: 500 },
    );
  }

  return Response.json({ success: true, payment_id: paymentRowId });
}
