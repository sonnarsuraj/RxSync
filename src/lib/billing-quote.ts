import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeBillingState, type BillingState, type LastPayment, type StoreBillingRow } from "@/lib/billing-quote-core";

// The pricing rules themselves live in billing-quote-core.ts (pure, unit-testable). This file only fetches
// the store row and its latest payment.
export * from "@/lib/billing-quote-core";

function istToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export async function getBillingState(storeId: number): Promise<BillingState | null> {
  const admin = createAdminClient();
  const { data: store } = await admin
    .from("stores")
    .select("plan, plan_term, subscription_status, paid_until, is_active, closed_at")
    .eq("id", storeId)
    .maybeSingle<StoreBillingRow>();
  if (!store) return null;

  // Only a paid-up 6-month store can upgrade, and only then is its last payment needed (for the credit).
  let lastPayment: LastPayment = null;
  if (store.plan === "pro" && store.plan_term === "6m") {
    const { data } = await admin
      .from("subscription_payments")
      .select("amount, period_start, period_end")
      .eq("store_id", storeId)
      .is("voided_at", null)
      .order("period_end", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle<NonNullable<LastPayment>>();
    lastPayment = data ?? null;
  }

  return computeBillingState(store, lastPayment, istToday());
}
