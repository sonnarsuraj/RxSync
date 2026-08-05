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

export function getAccountAccessBlock(store: {
  is_active: boolean;
  subscription_status: string;
  trial_ends_at: string | null;
}): AccessBlockReason | null {
  if (!store.is_active) return "suspended";

  switch (store.subscription_status) {
    case "trial":
      if (store.trial_ends_at && new Date(store.trial_ends_at) < new Date()) return "trial-ended";
      return null;
    case "active":
      return null;
    case "past_due":
      return "past-due";
    case "canceled":
      return "canceled";
    case "suspended":
      return "suspended";
    default:
      return "suspended";
  }
}

export function accessBlockRedirectPath(reason: AccessBlockReason): string {
  if (reason === "trial-ended") return "/trial-ended";
  return `/account-suspended?reason=${reason}`;
}
