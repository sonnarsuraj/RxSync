// Expense trends: spend per category per IST month, for a stacked-bar chart and a month-over-month table. Pure.
import { addMonths, lastMonths, monthKeyIST, pctChange } from "@/lib/month-utils";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type ExpenseInput = { category: string; amount: number | string; expense_date: string };

export type ExpenseTrend = {
  months: string[];
  /** categories ordered by total spend over the window, biggest first */
  categories: string[];
  /** cell[monthIndex][category] */
  cells: Record<string, number>[];
  monthTotals: number[];
  categoryTotals: { category: string; amount: number; sharePct: number; lastMonth: number; prevMonth: number; changePct: number | null }[];
  total: number;
  /** latest month vs the one before it */
  momChangePct: number | null;
};

export function buildExpenseTrend(expenses: ExpenseInput[], monthCount: number, endKey: string): ExpenseTrend {
  const months = lastMonths(monthCount, endKey);
  const idx = new Map(months.map((m, i) => [m, i]));
  const cells: Record<string, number>[] = months.map(() => ({}));
  const totals = new Map<string, number>();
  for (const e of expenses) {
    const i = idx.get(monthKeyIST(e.expense_date));
    if (i === undefined) continue;
    const amt = Number(e.amount);
    cells[i][e.category] = (cells[i][e.category] ?? 0) + amt;
    totals.set(e.category, (totals.get(e.category) ?? 0) + amt);
  }
  const categories = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
  const monthTotals = cells.map((c) => r2(Object.values(c).reduce((s, v) => s + v, 0)));
  for (const c of cells) for (const k of Object.keys(c)) c[k] = r2(c[k]);
  const total = r2(monthTotals.reduce((s, v) => s + v, 0));
  const last = months.length - 1;
  const categoryTotals = categories.map((category) => {
    const amount = r2(totals.get(category) ?? 0);
    const lastMonth = cells[last]?.[category] ?? 0;
    const prevMonth = cells[last - 1]?.[category] ?? 0;
    return { category, amount, sharePct: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0, lastMonth, prevMonth, changePct: pctChange(lastMonth, prevMonth) };
  });
  return {
    months,
    categories,
    cells,
    monthTotals,
    categoryTotals,
    total,
    momChangePct: months.length >= 2 ? pctChange(monthTotals[last], monthTotals[last - 1]) : null,
  };
}

/** Earliest instant the window needs (start of its first IST month is derived by the caller via monthRangeIST). */
export function windowStartKey(monthCount: number, endKey: string): string {
  return addMonths(endKey, -(monthCount - 1));
}
