// Which renewal reminder (if any) a store is due today. Pure, so the rules can
// be read and tested in one place.
//
// Paid (Pro) stores, by days until paid_until:
//   7..2  due_soon        1..0  due_today
//   -1..-4 grace          -5..-7 final_warning   (access stops after day -7)
//   -8..-14 lapsed        anything else: nothing
// Trial stores, by days until trial_ends_at:
//   3..2  trial_3d        1..0  trial_1d        -1..-3 trial_ended
//
// Each stage is sent at most once per period (renewal_reminders is unique on
// store + stage + period_end), so a missed day simply sends the stage for
// "today" — never a backlog. Renewing or extending a trial changes the period
// end, which starts a fresh cycle. The lockout day must match
// PAYMENT_GRACE_DAYS / private.store_in_good_standing.

import { PAYMENT_GRACE_DAYS } from "@/lib/auth/account-access";

export type RenewalStage =
  | "trial_3d"
  | "trial_1d"
  | "trial_ended"
  | "due_soon"
  | "due_today"
  | "grace"
  | "final_warning"
  | "lapsed";

export type RenewalStoreInput = {
  subscription_status: string;
  plan: string;
  is_active: boolean;
  closed_at: string | null;
  trial_ends_at: string | null;
  paid_until: string | null;
};

export type RenewalDue = {
  stage: RenewalStage;
  periodEnd: string; // YYYY-MM-DD
  daysLeft: number; // days until periodEnd (negative once past)
  lockDate: string | null; // paid stores: last day before access stops
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Calendar date (YYYY-MM-DD) in India for an instant. */
export function istDate(instant: Date | string = new Date()): string {
  const t = typeof instant === "string" ? new Date(instant).getTime() : instant.getTime();
  return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function renewalStageFor(store: RenewalStoreInput, today: string, nowMs: number = Date.now()): RenewalDue | null {
  if (store.closed_at || !store.is_active) return null;

  if (store.subscription_status === "trial" && store.trial_ends_at) {
    const periodEnd = istDate(store.trial_ends_at);
    const d = daysBetween(today, periodEnd);
    // A trial ends at an exact time (signup + N days), so "ends today" is only
    // true until that moment; after it, today counts as ended.
    const alreadyEnded = Date.parse(store.trial_ends_at) <= nowMs;
    const stage: RenewalStage | null =
      d === 0 && alreadyEnded
        ? "trial_ended"
        : d >= 2 && d <= 3
          ? "trial_3d"
          : d >= 0 && d <= 1
            ? "trial_1d"
            : d >= -3 && d <= -1
              ? "trial_ended"
              : null;
    return stage ? { stage, periodEnd, daysLeft: d, lockDate: null } : null;
  }

  if (store.subscription_status === "active" && store.plan === "pro" && store.paid_until) {
    const periodEnd = store.paid_until.slice(0, 10);
    const d = daysBetween(today, periodEnd);
    const g = PAYMENT_GRACE_DAYS;
    const stage: RenewalStage | null =
      d >= 2 && d <= 7
        ? "due_soon"
        : d >= 0 && d <= 1
          ? "due_today"
          : d >= -(g - 3) && d <= -1
            ? "grace"
            : d >= -g && d <= -(g - 2)
              ? "final_warning"
              : d >= -(g + 7) && d <= -(g + 1)
                ? "lapsed"
                : null;
    return stage ? { stage, periodEnd, daysLeft: d, lockDate: addDays(periodEnd, g) } : null;
  }

  return null;
}
