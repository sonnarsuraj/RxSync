/** Pure licence-expiry logic (shared by the licences page and the dashboard reminder card). Dates are IST calendar days. */

export type LicenceStatus = "valid" | "expiring" | "expired";

export const LICENCE_WARN_DAYS = 60;

const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" for the Indian calendar day of an instant. */
export function istDayKey(date: Date = new Date()): string {
  return new Date(date.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** Whole days from today (IST) to the expiry day; negative once expired, 0 = expires today. */
export function daysUntil(expiresOn: string, today: string = istDayKey()): number {
  const a = Date.parse(`${today}T00:00:00Z`);
  const b = Date.parse(`${expiresOn.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  return Math.round((b - a) / DAY_MS);
}

export function licenceStatus(expiresOn: string, today: string = istDayKey()): { status: LicenceStatus; daysLeft: number } {
  const daysLeft = daysUntil(expiresOn, today);
  if (daysLeft < 0) return { status: "expired", daysLeft };
  if (daysLeft <= LICENCE_WARN_DAYS) return { status: "expiring", daysLeft };
  return { status: "valid", daysLeft };
}

/** Licences that are expired or expire within `withinDays`, most urgent first. */
export function expiringLicences<T extends { expires_on: string }>(
  rows: T[],
  today: string = istDayKey(),
  withinDays: number = LICENCE_WARN_DAYS,
): (T & { daysLeft: number; status: LicenceStatus })[] {
  return rows
    .map((r) => ({ ...r, ...licenceStatus(r.expires_on, today) }))
    .filter((r) => r.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
