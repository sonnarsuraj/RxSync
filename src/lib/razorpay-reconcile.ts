import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpay } from "@/lib/razorpay";
import { activatePaidOrder, type ActivationResult } from "@/lib/razorpay-activate";

/**
 * Finds payments that were captured at Razorpay for this store's unpaid orders and activates them.
 * Used by the reconcile endpoint (the screen calls it when it opens / after a failed confirmation) and
 * by create-order, so a customer whose payment is stuck can never be sent to pay a second time.
 */
export async function reconcileStoreOrders(
  storeId: number,
  opts: { locale?: "en" | "hi" | "mr"; lookbackMs?: number; recheckMs?: number; max?: number } = {},
): Promise<ActivationResult[]> {
  const razorpay = getRazorpay();
  if (!razorpay) return [];
  const { locale, lookbackMs = 3 * 86_400_000, recheckMs = 2 * 60_000, max = 5 } = opts;

  const admin = createAdminClient();
  const { data: orders } = await admin
    .from("razorpay_orders")
    .select("razorpay_order_id, amount_paise, checked_at")
    .eq("store_id", storeId)
    .eq("status", "created")
    .gte("created_at", new Date(Date.now() - lookbackMs).toISOString())
    .order("created_at", { ascending: false })
    .limit(max);

  const activated: ActivationResult[] = [];
  for (const order of orders ?? []) {
    if (order.checked_at && Date.now() - new Date(order.checked_at).getTime() < recheckMs) continue;
    await admin
      .from("razorpay_orders")
      .update({ checked_at: new Date().toISOString() })
      .eq("razorpay_order_id", order.razorpay_order_id);
    try {
      const list = await razorpay.instance.orders.fetchPayments(order.razorpay_order_id);
      const items = (list as { items?: { id: string; status: string; amount: number | string }[] }).items ?? [];
      let paid = items.find((p) => p.status === "captured");
      if (!paid) {
        const auth = items.find((p) => p.status === "authorized");
        if (auth) {
          const captured = await razorpay.instance.payments.capture(auth.id, order.amount_paise, "INR");
          if (captured.status === "captured") paid = { id: auth.id, status: "captured", amount: order.amount_paise };
        }
      }
      if (!paid || Number(paid.amount) !== order.amount_paise) continue;
      activated.push(await activatePaidOrder(order.razorpay_order_id, paid.id, order.amount_paise, locale));
    } catch (error) {
      console.error("reconcile failed for", order.razorpay_order_id, error);
    }
  }
  return activated;
}
