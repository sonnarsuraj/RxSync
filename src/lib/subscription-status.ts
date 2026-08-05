/**
 * Shared display logic for a store's subscription/trial state — used by both
 * the profile dropdown (quick glance) and the Settings page (full detail),
 * so the two can never disagree about what "5 days left" actually means.
 */
export type SubscriptionDisplay = {
  status: string;
  statusLabel: string;
  planLabel: string;
  isTrial: boolean;
  /** Only meaningful when isTrial — days until trial_ends_at, floored at 0. */
  daysRemaining: number | null;
  /** Days since the store was created — shown alongside daysRemaining as "day N of a 14-day trial". */
  daysElapsed: number;
  trialEndsAt: string | null;
};

export function getSubscriptionDisplay(store: {
  subscription_status: string;
  plan: string;
  trial_ends_at: string | null;
  created_at: string;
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

  return {
    status: store.subscription_status,
    statusLabel,
    planLabel: store.plan === "pro" ? "Pro" : "Free",
    isTrial,
    daysRemaining,
    daysElapsed,
    trialEndsAt: store.trial_ends_at,
  };
}
