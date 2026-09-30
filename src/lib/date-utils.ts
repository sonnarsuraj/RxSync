/**
 * Indian Standard Time (IST) is UTC+5:30.
 * Server environments (e.g. Vercel) run in UTC. A standard `new Date().setHours(0, 0, 0, 0)`
 * zeroes out UTC hours, which in India (+5:30) corresponds to 5:30 AM IST.
 * This helper calculates the exact UTC Date timestamp representing 00:00:00.000 IST
 * for the current Indian calendar day, ensuring sales in the first 5.5 hours are not cut off.
 */
export function getStartOfTodayIST(date = new Date()): Date {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const targetUtc = date.getTime();
  const targetIst = new Date(targetUtc + IST_OFFSET_MS);
  const year = targetIst.getUTCFullYear();
  const month = targetIst.getUTCMonth();
  const day = targetIst.getUTCDate();
  // Return the UTC timestamp corresponding to 00:00:00 IST of that calendar day
  return new Date(Date.UTC(year, month, day, 0, 0, 0) - IST_OFFSET_MS);
}

export function getEndOfTodayIST(date = new Date()): Date {
  const start = getStartOfTodayIST(date);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

/** The current hour-of-day (0-23) in IST, regardless of the server's own timezone —
 * for anything display-only (e.g. "Good morning"/"Good evening") that shouldn't be
 * computed from the server's local `Date#getHours()` (UTC on Vercel). */
export function getISTHour(date = new Date()): number {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  return new Date(date.getTime() + IST_OFFSET_MS).getUTCHours();
}
