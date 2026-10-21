// The dashboard's "Today's Counter" figures. Pure, so the same rules as the Daily Collection page can be tested.
import { collectedByMode } from "./payment-split";

export type CounterSale = {
  total: number | string;
  amount_paid: number | string;
  payment_mode: string;
  /** Cash part of a split UPI bill. */
  cash_portion?: number | string | null;
};

export type CounterSummary = {
  billCount: number;
  /** Everything billed today, including the part left on credit. */
  totalSales: number;
  /** What was actually collected at the counter, by how it was paid. */
  cash: number;
  upi: number;
  card: number;
  /** Billed today but not paid at the counter: it went on the customer's udhaar. */
  onCredit: number;
  upiBills: number;
  averageBill: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Same split as the Daily Collection page: collected = what was paid, capped at the bill (a stray amount_paid above
 * the total is never money received); UPI and card are what they say, anything else (cash, or the part paid up front
 * on a credit bill) is cash; the unpaid rest is udhaar.
 */
export function summarizeCounter(sales: CounterSale[]): CounterSummary {
  let totalSales = 0;
  let cash = 0;
  let upi = 0;
  let card = 0;
  let onCredit = 0;
  let upiBills = 0;
  for (const sale of sales) {
    const part = collectedByMode(sale);
    totalSales += Number(sale.total);
    cash += part.cash;
    upi += part.upi;
    card += part.card;
    onCredit += part.credit;
    if (part.upi > 0) upiBills += 1;
  }
  const billCount = sales.length;
  return {
    billCount,
    totalSales: round2(totalSales),
    cash: round2(cash),
    upi: round2(upi),
    card: round2(card),
    onCredit: round2(onCredit),
    upiBills,
    averageBill: billCount > 0 ? round2(totalSales / billCount) : 0,
  };
}

/** Percentage change from yesterday to today, or null when there is no yesterday to compare with. */
export function percentChange(today: number, yesterday: number): number | null {
  if (!(yesterday > 0)) return null;
  return Math.round(((today - yesterday) / yesterday) * 1000) / 10;
}

/** Cash expected in the drawer: float + cash sales − cash handed back − cash expenses (+ udhaar taken in cash, if chosen). */
export function expectedDrawerCash(input: {
  openingFloat: number;
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  udhaarCollectedInCash: number;
}): number {
  return round2(input.openingFloat + input.cashSales - input.cashRefunds - input.cashExpenses + input.udhaarCollectedInCash);
}

/** Note denominations counted at the counter, largest first. */
export const DENOMINATIONS = [500, 200, 100, 50, 20, 10] as const;

export function countedTotal(counts: Partial<Record<(typeof DENOMINATIONS)[number], number>>, other: number): number {
  let sum = 0;
  for (const d of DENOMINATIONS) sum += d * Math.max(0, Math.floor(counts[d] ?? 0));
  return round2(sum + Math.max(0, other));
}
