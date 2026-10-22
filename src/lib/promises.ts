// Promise-to-pay helpers. A promise is stored as pending / kept / missed / cancelled, but there is no cron: a pending
// promise whose day has passed simply READS as missed. All dates are Indian calendar days ("YYYY-MM-DD").

export type PromiseStatus = "pending" | "kept" | "missed" | "cancelled";
export type PromiseBucket = "overdue" | "today" | "upcoming";

const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" of the Indian calendar day of an instant. */
export function todayKeyIST(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** What the UI shows: a pending promise that is past due reads as missed. */
export function effectiveStatus(status: PromiseStatus, promisedOn: string, today: string = todayKeyIST()): PromiseStatus {
  if (status === "pending" && promisedOn.slice(0, 10) < today) return "missed";
  return status;
}

export function promiseBucket(promisedOn: string, today: string = todayKeyIST()): PromiseBucket {
  const d = promisedOn.slice(0, 10);
  if (d < today) return "overdue";
  if (d === today) return "today";
  return "upcoming";
}

/** Whole days between two day keys (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / DAY_MS);
}

type Promisable = { status: PromiseStatus; promised_on: string; promised_amount: number | string; id?: number };

/**
 * Pending promises only, grouped overdue / today / upcoming. Overdue: oldest first (most overdue on top);
 * today and upcoming: soonest first, larger amount first on a tie.
 */
export function groupPromises<T extends Promisable>(rows: T[], today: string = todayKeyIST()): Record<PromiseBucket, T[]> {
  const out: Record<PromiseBucket, T[]> = { overdue: [], today: [], upcoming: [] };
  for (const r of rows) {
    if (r.status !== "pending") continue;
    out[promiseBucket(r.promised_on, today)].push(r);
  }
  const cmp = (a: T, b: T) =>
    a.promised_on.slice(0, 10).localeCompare(b.promised_on.slice(0, 10)) || Number(b.promised_amount) - Number(a.promised_amount) || (a.id ?? 0) - (b.id ?? 0);
  out.overdue.sort(cmp);
  out.today.sort(cmp);
  out.upcoming.sort(cmp);
  return out;
}

/** Total of the amounts, rounded to paise. */
export function sumPromised(rows: { promised_amount: number | string }[]): number {
  return Math.round(rows.reduce((s, r) => s + Number(r.promised_amount), 0) * 100) / 100;
}
