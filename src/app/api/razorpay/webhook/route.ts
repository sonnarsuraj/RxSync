import { AmountBelowMinimumError, activatePaidOrder } from "@/lib/razorpay-activate";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPaymentProblemEmail, sendRefundAlertEmail } from "@/lib/subscription-email";
import { isValidWebhookSignature } from "@/lib/razorpay";

// Safety net for the "paid, then closed the tab / lost network" case: Razorpay calls this after
// a successful capture. Set it up in Razorpay Dashboard -> Settings -> Webhooks with events
// `payment.captured` + `order.paid` and the same secret as RAZORPAY_WEBHOOK_SECRET.
// activatePaidOrder is idempotent, so racing the browser verify route is harmless.
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isValidWebhookSignature(rawBody, request.headers.get("x-razorpay-signature") ?? "")) {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } };
      refund?: { entity?: { payment_id?: string; amount?: number } };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Bad payload" }, { status: 400 });
  }

  // A refund (made from the Razorpay dashboard) does not end the plan by itself: tell the platform owner
  // so they can void the payment if access should stop.
  if (event.event === "refund.processed") {
    const refund = event.payload?.refund?.entity;
    if (refund?.payment_id && typeof refund.amount === "number") {
      const admin = createAdminClient();
      const { data: order } = await admin
        .from("razorpay_orders")
        .select("store_id, subscription_payment_id")
        .eq("razorpay_payment_id", refund.payment_id)
        .maybeSingle();
      if (order?.store_id) {
        const [{ data: store }, { data: pay }] = await Promise.all([
          admin.from("stores").select("name").eq("id", order.store_id).maybeSingle(),
          order.subscription_payment_id
            ? admin.from("subscription_payments").select("receipt_number").eq("id", order.subscription_payment_id).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        await sendRefundAlertEmail({
          storeName: store?.name ?? `store ${order.store_id}`,
          storeId: order.store_id,
          amount: refund.amount / 100,
          paymentId: refund.payment_id,
          receiptNumber: pay?.receipt_number ?? null,
        });
      }
    }
    return Response.json({ ok: true });
  }

  if (event.event !== "payment.captured" && event.event !== "order.paid") {
    return Response.json({ ok: true, ignored: true });
  }
  const payment = event.payload?.payment?.entity;
  if (!payment?.id || !payment.order_id || typeof payment.amount !== "number" || payment.status !== "captured") {
    return Response.json({ ok: true, ignored: true });
  }

  try {
    await activatePaidOrder(payment.order_id, payment.id, payment.amount);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Retrying can never fix these: acknowledge so Razorpay stops, and tell a human to look at the money.
    if (
      error instanceof AmountBelowMinimumError ||
      message.includes("amount mismatch") ||
      message.includes("store no longer exists")
    ) {
      console.error("Razorpay webhook: payment cannot be activated:", message, payment.order_id);
      await sendPaymentProblemEmail({
        reason: error instanceof AmountBelowMinimumError ? "amount below the plan price" : message,
        orderId: payment.order_id,
        paymentId: payment.id,
        amount: payment.amount / 100,
      });
      return Response.json({ ok: true, ignored: true });
    }
    // An order we didn't create (other Razorpay products on this account): acknowledge, don't retry.
    if (message.includes("unknown razorpay order")) return Response.json({ ok: true, ignored: true });
    console.error("Razorpay webhook finalize failed", error);
    return Response.json({ error: "Could not process" }, { status: 500 }); // Razorpay retries
  }
  return Response.json({ ok: true });
}
