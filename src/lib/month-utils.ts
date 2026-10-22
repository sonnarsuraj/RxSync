// IST calendar-month helpers shared by the money insight pages (profit & loss, expense trends). A "month key" is
// "YYYY-MM" in Indian Standard Time, so a bill at 1 am on the 1st belongs to the new month even though UTC says
// it is still the last day of the old one.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** "YYYY-MM" (IST) of an instant. */
export function monthKeyIST(date: Date | string): string {
  const d = new Date((typeof date === "string" ? new Date(date) : date).getTime() + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function currentMonthKeyIST(now: Date = new Date()): string {
  return monthKeyIST(now);
}

export function isMonthKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

/** Shifts a month key by n months (negative = back). */
export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** The instants [start, end) of an IST month: start = 00:00 IST on the 1st, end = 00:00 IST on the 1st of next month. */
export function monthRangeIST(key: string): { start: Date; end: Date } {
  const [y, m] = key.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
  const end = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
  return { start, end };
}

/** The last n month keys ending at (and including) `endKey`, oldest first. */
export function lastMonths(n: number, endKey: string = currentMonthKeyIST()): string[] {
  return Array.from({ length: n }, (_, i) => addMonths(endKey, i - (n - 1)));
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Oct 2026" - fixed English abbreviations so server and client render identically (no locale/ICU drift). */
export function monthLabel(key: string, withYear = true): string {
  const [y, m] = key.split("-").map(Number);
  return withYear ? `${MONTH_NAMES[m - 1]} ${y}` : MONTH_NAMES[m - 1];
}

/** Percentage change from prev to cur; null when there is no base to compare against (prev = 0). */
export function pctChange(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
}

/** CSV text with proper quoting (commas, quotes, newlines) and a leading BOM-free header row supplied by the caller. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
