// Birthday maths on the Indian calendar. A date of birth is "YYYY-MM-DD". Someone born on 29 Feb celebrates on
// 28 Feb in a year that has no 29 Feb. "Next 7 days" means 1..7 days after today; "this month" is the rest of the
// current month (after those 7 days), so every birthday lands in exactly one list.

export type BirthdayBucket = "today" | "week" | "month";

export function todayKeyIST(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, "0");

function parts(key: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(key);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y, m: mo, d };
}

/** The birthday's day key in a given year (29 Feb -> 28 Feb in a non-leap year). */
export function birthdayInYear(dob: string, year: number): string | null {
  const p = parts(dob);
  if (!p) return null;
  const day = p.m === 2 && p.d === 29 && !isLeap(year) ? 28 : p.d;
  return `${year}-${pad(p.m)}-${pad(day)}`;
}

/** The first birthday on or after `today` (rolls into next year when this year's has passed). */
export function nextBirthday(dob: string, today: string = todayKeyIST()): string | null {
  const ty = parts(today);
  if (!ty) return null;
  const thisYear = birthdayInYear(dob, ty.y);
  if (!thisYear) return null;
  return thisYear >= today ? thisYear : birthdayInYear(dob, ty.y + 1);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Days from today to the next birthday (0 = today). NaN for an invalid date. */
export function daysUntilBirthday(dob: string, today: string = todayKeyIST()): number {
  const next = nextBirthday(dob, today);
  return next ? daysBetween(today, next) : NaN;
}

/** Age they turn on the next birthday. */
export function turningAge(dob: string, today: string = todayKeyIST()): number | null {
  const next = nextBirthday(dob, today);
  const p = parts(dob);
  if (!next || !p) return null;
  return Number(next.slice(0, 4)) - p.y;
}

/** Which list a birthday belongs to, or null when it is beyond 7 days and not in the current month. */
export function birthdayBucket(dob: string, today: string = todayKeyIST()): BirthdayBucket | null {
  const days = daysUntilBirthday(dob, today);
  if (!Number.isFinite(days)) return null;
  if (days === 0) return "today";
  if (days <= 7) return "week";
  const next = nextBirthday(dob, today)!;
  return next.slice(0, 7) === today.slice(0, 7) ? "month" : null;
}

export type BirthdayEntry<T> = T & { days: number; on: string; age: number | null };

export function groupBirthdays<T extends { dob: string }>(rows: T[], today: string = todayKeyIST()): Record<BirthdayBucket, BirthdayEntry<T>[]> {
  const out: Record<BirthdayBucket, BirthdayEntry<T>[]> = { today: [], week: [], month: [] };
  for (const r of rows) {
    const b = birthdayBucket(r.dob, today);
    if (!b) continue;
    out[b].push({ ...r, days: daysUntilBirthday(r.dob, today), on: nextBirthday(r.dob, today)!, age: turningAge(r.dob, today) });
  }
  for (const k of Object.keys(out) as BirthdayBucket[]) out[k].sort((a, b) => a.days - b.days);
  return out;
}
