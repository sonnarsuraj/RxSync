// Suggested reorder level for a medicine that has none: enough to cover a week of the last 30 days' sales.
// Pure, so the rule can be unit tested; the server action only feeds it rows.

export const COVER_DAYS = 7;
export const WINDOW_DAYS = 30;
const MAX_LEVEL = 100000;

/** Units to keep on the shelf, or null when there were no sales to base it on (no guess is made). */
export function suggestReorderLevel(soldInWindow: number): number | null {
  if (!Number.isFinite(soldInWindow) || soldInWindow <= 0) return null;
  const level = Math.ceil((soldInWindow / WINDOW_DAYS) * COVER_DAYS);
  return Math.min(MAX_LEVEL, Math.max(1, level));
}
