/**
 * What `subscription_status` values actually mean for dashboard access —
 * centralized so there's exactly one place this logic can go stale.
 *
 * Deliberately fails CLOSED: only 'trial' (within its window) and 'active'
 * grant access. Every other value — including any future/unrecognized one —
 * blocks it. The previous version of this check only looked at `is_active`,
 * so an admin setting `subscription_status='suspended'` without ALSO
 * flipping the separate `is_active` toggle left the store fully accessible —
 * the status label was purely cosmetic. Never repeat that: a store is
 * blocked unless its status is explicitly on the allow-list, not the other
 * way around.
 */
export type AccessBlockReason = "suspended" | "trial-ended" | "past-due" | "canceled";

/**
 * Days a paid store keeps working after `paid_until` before access stops.
 * Must match the `+ 7` in private.store_in_good_standing (migration
 * 20261001173334), which enforces the same rule on every write.
 */
export const PAYMENT_GRACE_DAYS = 7;

/** Days left on a paid period, or of grace once past; shared by every admin/owner view. */
export function paidPeriodState(paidUntil: string) {
  const daysLeft = daysUntilDate(paidUntil);
  return {
    daysLeft,
    renewalDue: daysLeft <= 7,
    inGrace: daysLeft < 0 && daysLeft >= -PAYMENT_GRACE_DAYS,
    lockedOut: daysLeft < -PAYMENT_GRACE_DAYS,
  };
}

/** Whole days from today (local date) until `date` (YYYY-MM-DD); negative once past. */
export function daysUntilDate(date: string): number {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - todayUtc) / 86_400_000);
}

export function getAccountAccessBlock(store: {
  is_active: boolean;
  subscription_status: string;
  trial_ends_at: string | null;
  plan?: string;
  paid_until?: string | null;
}): AccessBlockReason | null {
  switch (store.subscription_status) {
    case "past_due":
      return "past-due";
    case "canceled":
      return "canceled";
    case "suspended":
      return "suspended";
    case "trial":
      if (store.trial_ends_at && new Date(store.trial_ends_at) < new Date()) {
        return "trial-ended";
      }
      if (!store.is_active) return "suspended";
      return null;
    case "active":
      if (!store.is_active) return "suspended";
      // Only a Pro store expires; NULL paid_until = no expiry (manually
      // granted Pro). Same rule as private.store_in_good_standing.
      if (store.plan === "pro" && store.paid_until && daysUntilDate(store.paid_until) < -PAYMENT_GRACE_DAYS) {
        return "past-due";
      }
      return null;
    default:
      if (!store.is_active) return "suspended";
      return "suspended";
  }
}

export function accessBlockRedirectPath(reason: AccessBlockReason): string {
  if (reason === "trial-ended") return "/trial-ended";
  return `/account-suspended?reason=${reason}`;
}
