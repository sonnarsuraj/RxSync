import { z } from "zod";
import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpay, isValidPaymentSignature } from "@/lib/razorpay";
import { AmountBelowMinimumError, activatePaidOrder } from "@/lib/razorpay-activate";
import { isSupportedLocale } from "@/i18n/config";

const bodySchema = z.object({
  razorpay_order_id: z.string().min(1).max(64),
  razorpay_payment_id: z.string().min(1).max(64),
  razorpay_signature: z.string().min(1).max(256),
});

// Safe to call again with the same payment (the screen's "Check again" does): activation is idempotent.
// `code` tells the screen which message to show: "pending" = money may have moved, don't pay twice.
export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Missing payment details.", code: "invalid" }, { status: 400 });
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;

  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again.", code: "auth" }, { status: 401 });

  // Signature mismatch: nothing is marked paid.
  if (!isValidPaymentSignature(orderId, paymentId, signature)) {
    return Response.json({ error: "Payment verification failed.", code: "invalid" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("razorpay_orders")
    .select("store_id, amount_paise")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  // Not our order, or another store's order.
  if (!order || order.store_id !== profile.store_id) {
    return Response.json({ error: "Order not found.", code: "invalid" }, { status: 404 });
  }

  // The signature proves order+payment belong together; ask Razorpay for the payment itself so the
  // amount/status are confirmed by them, and capture it if the account isn't set to auto-capture.
  const razorpay = getRazorpay();
  if (!razorpay) return Response.json({ error: "Online payments are not set up yet.", code: "pending" }, { status: 503 });
  try {
    let payment = await razorpay.instance.payments.fetch(paymentId);
    if (payment.order_id !== orderId || Number(payment.amount) !== order.amount_paise) {
      return Response.json({ error: "Payment verification failed.", code: "invalid" }, { status: 400 });
    }
    if (payment.status === "authorized") {
      payment = await razorpay.instance.payments.capture(paymentId, order.amount_paise, "INR");
    }
    if (payment.status !== "captured") {
      return Response.json({ error: "Payment was not completed.", code: "failed" }, { status: 400 });
    }
  } catch (error) {
    console.error("Razorpay payment check failed", error);
    return Response.json({ error: "We could not confirm the payment yet.", code: "pending" }, { status: 502 });
  }

  const localeCookie = (await cookies()).get("locale")?.value;
  const locale = isSupportedLocale(localeCookie) ? localeCookie : "en";
  try {
    const result = await activatePaidOrder(orderId, paymentId, order.amount_paise, locale);
    return Response.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AmountBelowMinimumError) {
      return Response.json(
        { error: "This payment is below the plan price, so the plan was not activated. Please contact support.", code: "invalid" },
        { status: 400 },
      );
    }
    console.error("activatePaidOrder failed", error);
    return Response.json({ error: "Payment received but could not be activated yet.", code: "pending" }, { status: 500 });
  }
}
