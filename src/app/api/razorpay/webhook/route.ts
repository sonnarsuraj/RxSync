import { createAdminClient } from "@/lib/supabase/admin";
import { isValidWebhookSignature } from "@/lib/razorpay";

// Safety net for the "paid, then closed the tab / lost network" case: Razorpay calls this after
// a successful capture. Set it up in Razorpay Dashboard -> Settings -> Webhooks with events
// `payment.captured` + `order.paid` and the same secret as RAZORPAY_WEBHOOK_SECRET.
// finalize_razorpay_order is idempotent, so racing the browser verify route is harmless.
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isValidWebhookSignature(rawBody, request.headers.get("x-razorpay-signature") ?? "")) {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } } };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Bad payload" }, { status: 400 });
  }

  if (event.event !== "payment.captured" && event.event !== "order.paid") {
    return Response.json({ ok: true, ignored: true });
  }
  const payment = event.payload?.payment?.entity;
  if (!payment?.id || !payment.order_id || typeof payment.amount !== "number" || payment.status !== "captured") {
    return Response.json({ ok: true, ignored: true });
  }

  const { error } = await createAdminClient().rpc("finalize_razorpay_order", {
    p_order_id: payment.order_id,
    p_payment_id: payment.id,
    p_amount_paise: payment.amount,
  });
  if (error) {
    // An order we didn't create (other Razorpay products on this account): acknowledge, don't retry.
    if (error.message.includes("unknown razorpay order")) return Response.json({ ok: true, ignored: true });
    console.error("Razorpay webhook finalize failed", error);
    return Response.json({ error: "Could not process" }, { status: 500 }); // Razorpay retries
  }
  return Response.json({ ok: true });
}
