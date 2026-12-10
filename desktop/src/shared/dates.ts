const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Today's India calendar date as YYYY-MM-DD, regardless of system timezone.
 * Mirrors `todayKeyIST()` in `src/lib/date-utils.ts` and `private.store_today()`.
 */
export function todayKeyIST(date = new Date()): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Returns true if a batch expiry date (YYYY-MM-DD) is strictly before today's India date.
 */
export function isExpiredIST(expiryDate: string, date = new Date()): boolean {
  return expiryDate.slice(0, 10) < todayKeyIST(date);
}
