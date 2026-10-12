import { paidPeriodState, PAYMENT_GRACE_DAYS } from "@/lib/auth/account-access";
import { isPlanTerm, type PlanTerm } from "@/lib/plans";

/**
 * Shared display logic for a store's subscription/trial state — used by both
 * the profile dropdown (quick glance) and the Settings page (full detail),
 * so the two can never disagree about what "5 days left" actually means.
 */
export type SubscriptionDisplay = {
  status: string;
  statusLabel: string;
  planLabel: string;
  /** The paid package ('6m' | '12m') — only for an active Pro store that has one recorded. */
  planTerm: PlanTerm | null;
  isTrial: boolean;
  /** Only meaningful when isTrial — days until trial_ends_at, floored at 0. */
  daysRemaining: number | null;
  /** Days since the store was created — shown alongside daysRemaining as "day N of a 14-day trial". */
  daysElapsed: number;
  trialEndsAt: string | null;
  /** Paid-through date for a paying store (YYYY-MM-DD), null = no expiry. */
  paidUntil: string | null;
  /** Days until paidUntil (negative once past); null when there's no paidUntil. */
  paidDaysLeft: number | null;
  /** Renewal within the reminder window (7 days) or already in grace. */
  renewalDue: boolean;
  /** Past paidUntil but still inside the grace period. */
  inGrace: boolean;
  /** Days of grace left (only meaningful when inGrace). */
  graceDaysLeft: number | null;
};

export function getSubscriptionDisplay(store: {
  subscription_status: string;
  plan: string;
  plan_term?: string | null;
  trial_ends_at: string | null;
  created_at: string;
  paid_until?: string | null;
}): SubscriptionDisplay {
  const isTrial = store.subscription_status === "trial";
  let daysRemaining: number | null = null;
  if (isTrial && store.trial_ends_at) {
    const msLeft = new Date(store.trial_ends_at).getTime() - Date.now();
    daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
  }
  const daysElapsed = Math.max(0, Math.floor((Date.now() - new Date(store.created_at).getTime()) / (1000 * 60 * 60 * 24)));

  const statusLabel =
    store.subscription_status === "past_due"
      ? "Past Due"
      : store.subscription_status === "canceled"
      ? "Canceled"
      : store.subscription_status === "suspended"
      ? "Suspended"
      : store.subscription_status === "trial"
      ? "Trial"
      : "Active";

  // Only a paying (Pro) store has a paid period that can run out.
  const paidUntil = store.subscription_status === "active" && store.plan === "pro" ? (store.paid_until ?? null) : null;
  const period = paidUntil ? paidPeriodState(paidUntil) : null;
  const paidDaysLeft = period?.daysLeft ?? null;
  const inGrace = period?.inGrace ?? false;

  return {
    status: store.subscription_status,
    statusLabel,
    planLabel: store.plan === "pro" ? "Pro" : "Free",
    planTerm:
      store.subscription_status === "active" && store.plan === "pro" && isPlanTerm(store.plan_term)
        ? store.plan_term
        : null,
    isTrial,
    daysRemaining,
    daysElapsed,
    trialEndsAt: store.trial_ends_at,
    paidUntil,
    paidDaysLeft,
    renewalDue: period?.renewalDue ?? false,
    inGrace,
    graceDaysLeft: inGrace && paidDaysLeft !== null ? PAYMENT_GRACE_DAYS + paidDaysLeft : null,
  };
}
