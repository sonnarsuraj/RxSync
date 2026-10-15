import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpay } from "@/lib/razorpay";
import { activatePaidOrder, type ActivationResult } from "@/lib/razorpay-activate";
import { isSupportedLocale } from "@/i18n/config";

// Self-healing: "I paid but the plan did not change" (tab closed, network dropped, activation failed).
// Looks at this store's recent unpaid orders, asks Razorpay whether any got a captured payment, and
// activates it. The screen calls this when it opens and after a failed confirmation. Throttled per
// order so an abandoned order is not re-checked on every visit.
const LOOKBACK_MS = 3 * 86_400_000;
const RECHECK_MS = 2 * 60_000;
const MAX_ORDERS = 5;

export async function POST() {
  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (profile.role !== "owner" || !profile.store_id) return Response.json({ activated: [] });

  const razorpay = getRazorpay();
  if (!razorpay) return Response.json({ activated: [] });

  const admin = createAdminClient();
  const { data: orders } = await admin
    .from("razorpay_orders")
    .select("razorpay_order_id, amount_paise, checked_at")
    .eq("store_id", profile.store_id)
    .eq("status", "created")
    .gte("created_at", new Date(Date.now() - LOOKBACK_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_ORDERS);

  const localeCookie = (await cookies()).get("locale")?.value;
  const locale = isSupportedLocale(localeCookie) ? localeCookie : "en";
  const activated: ActivationResult[] = [];

  for (const order of orders ?? []) {
    if (order.checked_at && Date.now() - new Date(order.checked_at).getTime() < RECHECK_MS) continue;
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

  return Response.json({ activated }, { headers: { "Cache-Control": "no-store" } });
}
