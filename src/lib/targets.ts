// Monthly sales target maths. Months are Indian calendar months; a month is stored as its first day ("YYYY-MM-01").

const IST_OFFSET_MS = 5.5 * 3600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** "YYYY-MM-DD" of the Indian calendar day of an instant. */
export function istDateKey(date: Date = new Date()): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** First day of the Indian month containing the instant, "YYYY-MM-01". */
export function monthStartKey(date: Date = new Date()): string {
  return `${istDateKey(date).slice(0, 7)}-01`;
}

export function daysInMonth(monthKey: string): number {
  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The month as UTC instants: [00:00 IST on the 1st, 00:00 IST on the 1st of the next month). */
export function monthRangeUtc(monthKey: string): { startIso: string; endIso: string } {
  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  const start = Date.UTC(y, m - 1, 1) - IST_OFFSET_MS;
  const end = Date.UTC(y, m, 1) - IST_OFFSET_MS;
  return { startIso: new Date(start).toISOString(), endIso: new Date(end).toISOString() };
}

export function isMonthKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(v);
}

/** Parses what an owner types ("1,50,000", "Rs 2.5") into a positive amount, or null. */
export function parseTargetAmount(raw: string): number | null {
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 && n <= 99_999_999_999 ? r2(n) : null;
}

export type TargetProgress = {
  target: number;
  achieved: number;
  /** Achieved as % of target (can exceed 100). */
  pct: number;
  daysInMonth: number;
  /** Days of the month done including today (0 before the month starts, capped at the month length). */
  elapsedDays: number;
  /** What the straight-line pace says should be sold by now. */
  expectedByNow: number;
  /** achieved - expectedByNow (negative = behind). */
  paceDiff: number;
  onTrack: boolean;
  /** Straight-line month-end projection from the daily average so far. */
  projected: number;
  /** Still to sell to hit the target (0 when reached). */
  remaining: number;
  /** Per remaining day (including today) to hit the target; null when no days remain or the target is reached. */
  dailyNeeded: number | null;
  /** The month shown is already over. */
  monthOver: boolean;
};

export function computeTargetProgress(input: { target: number; achieved: number; monthKey: string; todayKey?: string }): TargetProgress {
  const target = Math.max(0, input.target);
  const achieved = Math.max(0, input.achieved);
  const dim = daysInMonth(input.monthKey);
  const today = input.todayKey ?? istDateKey();
  const mk = input.monthKey.slice(0, 7);
  const todayMonth = today.slice(0, 7);
  let elapsed: number;
  if (todayMonth < mk) elapsed = 0;
  else if (todayMonth > mk) elapsed = dim;
  else elapsed = Math.min(dim, Number(today.slice(8, 10)));
  const expectedByNow = r2((target * elapsed) / dim);
  const remaining = r2(Math.max(0, target - achieved));
  const daysLeft = elapsed === 0 ? dim : dim - elapsed + 1; // today still counts while the month runs
  const monthOver = todayMonth > mk;
  return {
    target,
    achieved,
    pct: target > 0 ? Math.round((achieved / target) * 1000) / 10 : 0,
    daysInMonth: dim,
    elapsedDays: elapsed,
    expectedByNow,
    paceDiff: r2(achieved - expectedByNow),
    onTrack: achieved >= expectedByNow,
    projected: elapsed > 0 ? r2((achieved / elapsed) * dim) : 0,
    remaining,
    dailyNeeded: remaining > 0 && !monthOver ? r2(remaining / Math.max(1, daysLeft)) : null,
    monthOver,
  };
}
