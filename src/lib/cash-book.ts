// Daily cash book maths. Pure: the page/server action feed it rows, so the rules can be unit tested.
// Collections follow lib/payment-split.ts (cash incl. the cash part of a split bill and the part paid up front on a
// credit bill); the drawer formula is lib/dashboard-counter.ts's expectedDrawerCash.
import { collectedByMode, type PaidSale } from "./payment-split";
import { countedTotal, DENOMINATIONS, expectedDrawerCash } from "./dashboard-counter";

export { DENOMINATIONS };

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export const isDayKey = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

/** Today's calendar date in India as YYYY-MM-DD. */
export function todayIST(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** day +/- n calendar days. */
export function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The instants [start, end) of an Indian calendar day. */
export function dayBoundsIST(day: string): { start: string; end: string } {
  const startMs = new Date(`${day}T00:00:00Z`).getTime() - IST_OFFSET_MS;
  return { start: new Date(startMs).toISOString(), end: new Date(startMs + 24 * 60 * 60 * 1000).toISOString() };
}

export type CashReturn = { total_refund: number | string; sales: { customer_id: number | null; status: string } | null };
export type CashExpense = { amount: number | string; payment_mode: string };
export type CashPayment = { amount: number | string };

export type DayFigures = {
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  udhaarCollected: number;
};

/**
 * Same rules as the Daily Collection page: cash sales from collectedByMode; refunds only for walk-in bills that
 * are not cancelled (a customer's return credits their udhaar and never leaves the drawer); only cash expenses;
 * udhaar payments are stored as negative ledger amounts, so take the magnitude.
 */
export function dayFigures(input: {
  sales: PaidSale[];
  returns: CashReturn[];
  expenses: CashExpense[];
  udhaarPayments: CashPayment[];
}): DayFigures {
  let cashSales = 0;
  for (const s of input.sales) cashSales += collectedByMode(s).cash;
  const cashRefunds = input.returns
    .filter((r) => r.sales && r.sales.customer_id === null && r.sales.status !== "cancelled")
    .reduce((t, r) => t + Number(r.total_refund), 0);
  const cashExpenses = input.expenses.filter((e) => e.payment_mode === "cash").reduce((t, e) => t + Number(e.amount), 0);
  const udhaarCollected = Math.max(0, input.udhaarPayments.reduce((t, p) => t - Number(p.amount), 0));
  return {
    cashSales: round2(cashSales),
    cashRefunds: round2(cashRefunds),
    cashExpenses: round2(cashExpenses),
    udhaarCollected: round2(udhaarCollected),
  };
}

export function expectedCash(figures: DayFigures, openingFloat: number, includeUdhaar: boolean): number {
  return expectedDrawerCash({
    openingFloat: Math.max(0, Number(openingFloat) || 0),
    cashSales: figures.cashSales,
    cashRefunds: figures.cashRefunds,
    cashExpenses: figures.cashExpenses,
    udhaarCollectedInCash: includeUdhaar ? figures.udhaarCollected : 0,
  });
}

export type VarianceStatus = "match" | "short" | "over";
export const varianceOf = (counted: number, expected: number) => round2(counted - expected);
export const varianceStatus = (variance: number): VarianceStatus => (Math.abs(variance) < 0.005 ? "match" : variance < 0 ? "short" : "over");

export type DenomCounts = Partial<Record<(typeof DENOMINATIONS)[number], number>>;
export type StoredDenominations = Record<string, number>;

/** Cleans untrusted counts into whole non-negative notes per denomination plus a coins/other amount. */
export function normalizeDenominations(raw: unknown): { counts: DenomCounts; coins: number } {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const counts: DenomCounts = {};
  for (const d of DENOMINATIONS) {
    const n = Math.floor(Number(obj[String(d)] ?? 0));
    if (Number.isFinite(n) && n > 0) counts[d] = Math.min(n, 1_000_000);
  }
  const coinsRaw = Number(obj.coins ?? 0);
  const coins = Number.isFinite(coinsRaw) && coinsRaw > 0 ? round2(Math.min(coinsRaw, 1e9)) : 0;
  return { counts, coins };
}

export function toStoredDenominations(counts: DenomCounts, coins: number): StoredDenominations {
  const out: StoredDenominations = {};
  for (const d of DENOMINATIONS) if ((counts[d] ?? 0) > 0) out[String(d)] = counts[d] as number;
  if (coins > 0) out.coins = coins;
  return out;
}

export function countedFromStored(raw: unknown): number {
  const { counts, coins } = normalizeDenominations(raw);
  return countedTotal(counts, coins);
}

export type SavedDay = { day: string; counted_cash: number | string; locked_at?: string | null };

/** Opening float suggestion: the counted cash of the latest saved day BEFORE `day`, else 0. */
export function suggestedOpeningFloat(saved: SavedDay[], day: string): number {
  let best: SavedDay | null = null;
  for (const s of saved) if (s.day < day && (!best || s.day > best.day)) best = s;
  return best ? round2(Number(best.counted_cash)) : 0;
}

export type HistoryRow = { day: string; opening_float: number | string; expected_cash: number | string; counted_cash: number | string; variance: number | string; locked_at: string | null };

export function historyCsvRows(rows: HistoryRow[]): (string | number)[][] {
  return rows.map((r) => [r.day, Number(r.opening_float).toFixed(2), Number(r.expected_cash).toFixed(2), Number(r.counted_cash).toFixed(2), Number(r.variance).toFixed(2), r.locked_at ? "locked" : "open"]);
}

export function historyTotals(rows: HistoryRow[]): { days: number; short: number; over: number; matched: number; netVariance: number } {
  let short = 0;
  let over = 0;
  let matched = 0;
  let net = 0;
  for (const r of rows) {
    const v = Number(r.variance);
    net += v;
    const s = varianceStatus(v);
    if (s === "short") short += 1;
    else if (s === "over") over += 1;
    else matched += 1;
  }
  return { days: rows.length, short, over, matched, netVariance: round2(net) };
}
