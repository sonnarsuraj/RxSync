// "This month with RxSync": the owner's month so far in five plain numbers, compared with the SAME stretch of last
// month (not the whole of it, which would always look worse on the 5th). Pure, so the date edges are testable.
import { addMonths, monthKeyIST, monthRangeIST, pctChange } from "@/lib/month-utils";

const DAY = 86_400_000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type ReviewSale = { total: number | string; sale_date: string };
export type ReviewCredit = { amount: number | string };

export type MonthWindow = {
  monthKey: string;
  start: Date;
  /** Start of the previous month. */
  prevStart: Date;
  /** The instant in the previous month that matches "now" in this one (never past this month's start). */
  prevSameEnd: Date;
  /** Calendar days (IST) from the 1st up to and including today. */
  elapsedDays: number;
  totalDays: number;
};

export function monthWindow(now: Date = new Date()): MonthWindow {
  const monthKey = monthKeyIST(now);
  const { start, end } = monthRangeIST(monthKey);
  const prevStart = monthRangeIST(addMonths(monthKey, -1)).start;
  const prevSameEnd = new Date(Math.min(prevStart.getTime() + (now.getTime() - start.getTime()), start.getTime()));
  return {
    monthKey,
    start,
    prevStart,
    prevSameEnd,
    elapsedDays: Math.floor((now.getTime() - start.getTime()) / DAY) + 1,
    totalDays: Math.round((end.getTime() - start.getTime()) / DAY),
  };
}

export type MonthReview = {
  monthKey: string;
  elapsedDays: number;
  totalDays: number;
  sales: number;
  bills: number;
  /** Distinct IST days with at least one bill. */
  daysBilled: number;
  /** Same stretch of last month; null change when there was nothing to compare against. */
  prevSales: number;
  changePct: number | null;
  /** Udhaar money received this month, with reversed payments taken back out. */
  udhaarCollected: number;
  newCustomers: number;
};

const istDay = (iso: string) => new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * `sales` are the completed bills from the start of last month up to now. `credits` are this month's udhaar payment rows
 * plus payment-reversal rows (payments are stored negative, a reversal is a positive row), so the collected amount is the
 * negated sum, never below zero.
 */
export function buildMonthReview(input: { now?: Date; sales: ReviewSale[]; credits: ReviewCredit[]; newCustomers: number }): MonthReview {
  const now = input.now ?? new Date();
  const w = monthWindow(now);
  let sales = 0;
  let bills = 0;
  let prevSales = 0;
  const days = new Set<string>();
  for (const s of input.sales) {
    const t = new Date(s.sale_date).getTime();
    const total = Number(s.total);
    if (!Number.isFinite(total) || Number.isNaN(t)) continue;
    if (t >= w.start.getTime()) {
      sales += total;
      bills++;
      days.add(istDay(s.sale_date));
    } else if (t >= w.prevStart.getTime() && t < w.prevSameEnd.getTime()) {
      prevSales += total;
    }
  }
  const credited = input.credits.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  return {
    monthKey: w.monthKey,
    elapsedDays: w.elapsedDays,
    totalDays: w.totalDays,
    sales: r2(sales),
    bills,
    daysBilled: days.size,
    prevSales: r2(prevSales),
    changePct: pctChange(sales, prevSales),
    udhaarCollected: Math.max(0, r2(-credited)),
    newCustomers: input.newCustomers,
  };
}
