// Pure helpers behind the desktop dashboard's charts (daily revenue series, hourly rush, payment mix, sparkline).
// No I/O, so the IST-day and rush-hour rules can be tested.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DayPoint = { date: string; label: string; total: number; count: number };

/** Calendar date in India (YYYY-MM-DD). UTC keys would push every evening bill to the wrong day. */
export function istDateKey(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Hour of day in India (0-23) for a timestamp. */
export function istHourOf(iso: string): number {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).getUTCHours();
}

/**
 * One point per IST calendar day for the last `days` days, ending today, oldest first. Days with no bills are
 * zero-filled so the chart never skips a date. `startOfToday` is IST midnight as a Date (getStartOfTodayIST).
 */
export function buildDailySeries(sales: { sale_date: string; total: number | string }[], days: number, startOfToday: Date): DayPoint[] {
  const totalByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();
  for (const sale of sales) {
    const key = istDateKey(new Date(sale.sale_date));
    totalByDay.set(key, (totalByDay.get(key) ?? 0) + Number(sale.total));
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
  }
  const first = startOfToday.getTime() - (days - 1) * DAY_MS;
  return Array.from({ length: days }, (_, index) => {
    const date = istDateKey(new Date(first + index * DAY_MS));
    return {
      date,
      label: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      total: Math.round((totalByDay.get(date) ?? 0) * 100) / 100,
      count: countByDay.get(date) ?? 0,
    };
  });
}

export type HourBucket = { hour: number; count: number; peak: boolean };

/**
 * Bills per IST hour. Always covers the shop-hours window `fromHour`..`toHour`, widened if bills were rung outside it,
 * so a late-night store isn't silently dropped. "Peak" = busy hours (at least 70% of the busiest hour), which is
 * learned from the store's own bills rather than assuming a clinic schedule.
 */
export function buildHourlyRush(sales: { sale_date: string }[], fromHour = 9, toHour = 22): HourBucket[] {
  const counts = new Map<number, number>();
  for (const sale of sales) {
    const h = istHourOf(sale.sale_date);
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  let lo = fromHour;
  let hi = toHour;
  for (const h of counts.keys()) {
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const max = Math.max(0, ...counts.values());
  return Array.from({ length: hi - lo + 1 }, (_, i) => {
    const hour = lo + i;
    const count = counts.get(hour) ?? 0;
    return { hour, count, peak: max > 0 && count > 0 && count >= max * 0.7 };
  });
}

/** "9 AM", "12 PM", "10 PM" for an hour 0-23. */
export function hourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? "AM" : "PM"}`;
}

export type MixSlice = { key: string; amount: number; pct: number };

/** Shares of the collected total, in the order given; zero slices are dropped. Percentages are rounded to 0.1. */
export function paymentMix(parts: { key: string; amount: number }[]): { total: number; slices: MixSlice[] } {
  const total = parts.reduce((s, p) => s + Math.max(0, p.amount), 0);
  const slices = parts
    .filter((p) => p.amount > 0)
    .map((p) => ({ key: p.key, amount: p.amount, pct: total > 0 ? Math.round((p.amount / total) * 1000) / 10 : 0 }));
  return { total: Math.round(total * 100) / 100, slices };
}

/** SVG polyline points for a tiny trend line inside a `w` x `h` box (flat line in the middle when nothing varies). */
export function sparklinePoints(values: number[], w: number, h: number, pad = 3): string {
  if (values.length === 0) return "";
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  return values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * w : w / 2;
      const y = span > 0 ? h - pad - ((v - min) / span) * (h - 2 * pad) : h / 2;
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(" ");
}

export type RxBill = { id: number; sale_number: string; sale_date: string; doctor_name: string | null; doctor_reg_no: string | null };

/** How many prescription bills carry both the doctor's name and registration number, and which ones don't. */
export function summarizeRxRegister(bills: RxBill[]): { total: number; complete: number; pct: number | null; missing: (RxBill & { noDoctor: boolean; noRegNo: boolean })[] } {
  const filled = (s: string | null) => !!s && s.trim() !== "";
  const missing = bills
    .map((b) => ({ ...b, noDoctor: !filled(b.doctor_name), noRegNo: !filled(b.doctor_reg_no) }))
    .filter((b) => b.noDoctor || b.noRegNo);
  const total = bills.length;
  const complete = total - missing.length;
  return { total, complete, pct: total > 0 ? Math.floor((complete / total) * 100) : null, missing };
}

/** ₹ in a few characters for a chart centre: ₹850, ₹27.4k, ₹1.2L, ₹3.5Cr (Indian lakh/crore units). */
export function formatCompactInr(n: number): string {
  const v = Math.abs(n);
  const trim = (x: number) => String(Math.round(x * 10) / 10);
  const sign = n < 0 ? "-" : "";
  if (v >= 1e7) return `${sign}₹${trim(v / 1e7)}Cr`;
  if (v >= 1e5) return `${sign}₹${trim(v / 1e5)}L`;
  if (v >= 1e3) return `${sign}₹${trim(v / 1e3)}k`;
  return `${sign}₹${Math.round(v)}`;
}

/** The prescription-register summary plus what the modal/sheet needs to list the bills that are missing details. */
export type RxAudit = ReturnType<typeof summarizeRxRegister> & {
  /** Dates for the bills listed in `missing`, formatted on the server (id -> label). */
  dates: Record<number, string>;
  /** True when the 90-day read hit the row cap, so older Rx bills may not be counted. */
  capped: boolean;
};
