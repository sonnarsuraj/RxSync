// The free-trial clock. A new owner often signs up on one day and loads their medicines a few days later, so a plain
// "14 days from signup" burns trial days before they have billed once. The rule: the 14 days count from the FIRST BILL,
// but never from later than day 7 after signup (so waiting longer buys nothing more). Pure, so the date edges are tested.

export const TRIAL_DAYS = 14;
/** The trial clock starts no later than this many days after signup, billed or not. */
export const TRIAL_START_LATEST_DAY = 7;

const DAY = 86_400_000;

/**
 * When the trial should end once the store's first bill happens, or null if nothing should change.
 *
 *   start  = the earlier of (first bill, signup + 7 days)
 *   target = start + 14 days
 *
 * The end date only ever moves LATER (an admin-extended trial is never shortened), and only while the trial is still
 * running at the moment of the bill (an already-expired trial is never revived by a late bill).
 */
export function trialEndAfterFirstBill(input: { createdAt: Date; firstBillAt: Date; currentEnd: Date }): Date | null {
  const { createdAt, firstBillAt, currentEnd } = input;
  if ([createdAt, firstBillAt, currentEnd].some((d) => Number.isNaN(d.getTime()))) return null;
  if (currentEnd.getTime() <= firstBillAt.getTime()) return null;
  const start = Math.min(firstBillAt.getTime(), createdAt.getTime() + TRIAL_START_LATEST_DAY * DAY);
  const target = start + TRIAL_DAYS * DAY;
  return target > currentEnd.getTime() ? new Date(target) : null;
}
