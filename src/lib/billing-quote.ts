import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_MONTHS, PLAN_PRICE, isPlanTerm, withGst, type PlanTerm } from "@/lib/plans";

/**
 * What buying a package costs THIS store right now, and what it grants. The one place that decides it:
 * the confirmation screen (GET /api/razorpay/quote), the amount charged (create-order) and the period
 * granted (finalize_razorpay_order, via razorpay_orders.kind) all follow it, so they can never disagree.
 *
 *  - new      not paid up (trial / Free / lapsed): full price, runs from today.
 *  - renew    same package while still paid up: full price, stacked after the current end date.
 *  - upgrade  6 months -> 12 months while paid up: 12-month price minus the unused value of the 6-month
 *             period, and the 12 months run from today (not stacked, or they'd pay for 18).
 *  - blocked  12 months -> 6 months is refused (it would take staff logins away), and a plan with no
 *             expiry date (manually granted) has nothing to buy.
 */
export type QuoteKind = "new" | "renew" | "upgrade";

export type Quote = {
  term: PlanTerm;
  kind: QuoteKind;
  /** Package price (with GST when GST is on), paise. */
  listPaise: number;
  /** Unused value of the current package deducted from the price, paise (upgrade only). */
  creditPaise: number;
  /** What is charged, paise. */
  amountPaise: number;
  /** First and last day of the period this payment buys, YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  /** Days of the current package the credit is for (upgrade only). */
  creditDays: number;
};

export type BlockedQuote = { term: PlanTerm; blocked: true; reason: "downgrade" | "no_expiry" };

export type BillingState = {
  /** The package the store is paid up on right now; null = trial / Free / lapsed. */
  currentTerm: PlanTerm | null;
  paidUntil: string | null;
  daysLeft: number | null;
  /** True when an admin closed or suspended the store: online payment is refused. */
  locked: boolean;
  today: string;
  quotes: Record<PlanTerm, Quote | BlockedQuote>;
};

// Razorpay live-gateway test: this store is charged the minimum ₹1 so the real flow can be checked
// end to end. Remove before real customers pay (one place, on purpose).
const ONE_RUPEE_TEST_STORE_IDS = new Set([39]);

function istToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

const toUtc = (d: string) => {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, day);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function daysBetween(from: string, to: string) {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** Calendar months, clamped to the end of the month like Postgres (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return fromUtc(target.getTime());
}

export async function getBillingState(storeId: number): Promise<BillingState | null> {
  const admin = createAdminClient();
  const { data: store } = await admin
    .from("stores")
    .select("plan, plan_term, subscription_status, paid_until, is_active, closed_at")
    .eq("id", storeId)
    .maybeSingle();
  if (!store) return null;

  const today = istToday();
  const paidUntil = store.paid_until ? String(store.paid_until).slice(0, 10) : null;
  const goodStanding = store.plan === "pro" && store.subscription_status === "active" && store.is_active && !store.closed_at;
  const activePaid = goodStanding && !!paidUntil && paidUntil >= today;
  const noExpiry = goodStanding && !paidUntil;
  // A Pro store with no recorded package is a manual grant with full access: treat it as the 12-month package.
  const currentTerm: PlanTerm | null =
    activePaid || noExpiry ? (isPlanTerm(store.plan_term) ? store.plan_term : "12m") : null;
  const locked = !!store.closed_at || store.subscription_status === "suspended" || store.subscription_status === "canceled" || !store.is_active;

  let lastPayment: { amount: number | string; period_start: string; period_end: string } | null = null;
  if (activePaid && currentTerm === "6m") {
    const { data } = await admin
      .from("subscription_payments")
      .select("amount, period_start, period_end")
      .eq("store_id", storeId)
      .is("voided_at", null)
      .order("period_end", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    lastPayment = data ?? null;
  }

  const build = (term: PlanTerm): Quote | BlockedQuote => {
    if (noExpiry) return { term, blocked: true, reason: "no_expiry" };
    if (currentTerm === "12m" && term === "6m") return { term, blocked: true, reason: "downgrade" };

    const listPaise = withGst(PLAN_PRICE[term]) * 100;
    let kind: QuoteKind = "new";
    let creditPaise = 0;
    let creditDays = 0;
    // Same rule as finalize_razorpay_order: stack after a future paid_until, otherwise start today.
    let startDate = paidUntil && paidUntil > today ? paidUntil : today;

    if (activePaid && currentTerm === "6m" && term === "12m") {
      kind = "upgrade";
      startDate = today; // the new 12 months start now; the unused 6-month value is credited instead
      const periodStart = lastPayment?.period_start?.slice(0, 10) ?? addMonths(paidUntil!, -PLAN_MONTHS["6m"]);
      const periodDays = Math.max(1, daysBetween(periodStart, paidUntil!));
      creditDays = Math.min(Math.max(daysBetween(today, paidUntil!), 0), periodDays);
      const paidPaise = lastPayment ? Math.round(Number(lastPayment.amount) * 100) : 0;
      creditPaise = Math.round((paidPaise * creditDays) / periodDays);
      // Never charge below Razorpay's ₹1 minimum, and never credit more than the new price.
      creditPaise = Math.min(creditPaise, Math.max(listPaise - 100, 0));
    } else if (activePaid && currentTerm === term) {
      kind = "renew";
      startDate = paidUntil!;
    }

    let amountPaise = listPaise - creditPaise;
    if (ONE_RUPEE_TEST_STORE_IDS.has(storeId)) amountPaise = 100;

    return {
      term,
      kind,
      listPaise,
      creditPaise,
      amountPaise,
      startDate,
      endDate: addMonths(startDate, PLAN_MONTHS[term]),
      creditDays,
    };
  };

  return {
    currentTerm,
    paidUntil,
    daysLeft: paidUntil ? daysBetween(today, paidUntil) : null,
    locked,
    today,
    quotes: { "6m": build("6m"), "12m": build("12m") },
  };
}

export function isBlocked(q: Quote | BlockedQuote): q is BlockedQuote {
  return "blocked" in q;
}
