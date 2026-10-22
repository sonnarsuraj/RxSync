// Monthly profit & loss maths. Revenue and cost are ex-GST (the same basis as the Gross Profit page): what the shop
// actually earned, not the tax it collected for the government.
import { computeLineGst } from "@/lib/gst-calculations";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type SaleItemInput = {
  batch_id: number | null;
  quantity: number;
  free_quantity: number;
  unit_price: number;
  discount_percent: number | null;
  gst_percent: number | null;
};

/**
 * Share of a line's value that survives the invoice-level discount. Line rows are stored before that discount, while
 * sales.total is after it, so the bill's real value is total / (total + discount). 1 when the bill had no discount.
 */
export function billFactor(sale: { total?: number | string | null; discount_amount?: number | string | null } | null | undefined): number {
  const d = Number(sale?.discount_amount ?? 0);
  const t = Number(sale?.total ?? 0);
  if (!(d > 0) || !(t + d > 0)) return 1;
  return t / (t + d);
}

export type PnlLine = { taxable: number; cost: number; costKnown: boolean };

/** One sold line -> ex-GST revenue and cost. Every unit that left the shelf (paid + free) carries cost. */
export function saleLine(item: SaleItemInput, saleDate: string, costByBatch: Map<number, number>, factor = 1): PnlLine {
  const { lineTaxable } = computeLineGst(item, saleDate);
  const unitCost = item.batch_id !== null ? costByBatch.get(item.batch_id) : undefined;
  return {
    taxable: lineTaxable * factor,
    cost: (item.quantity + item.free_quantity) * (unitCost ?? 0),
    costKnown: unitCost !== undefined,
  };
}

/** One returned line (credit note) -> the ex-GST revenue taken back and the cost of the stock that came back. */
export function returnLine(
  r: { refund_amount: number; quantity: number; batch_id: number | null; gst_percent: number | null },
  costByBatch: Map<number, number>,
): PnlLine {
  const unitCost = r.batch_id !== null ? costByBatch.get(r.batch_id) : undefined;
  return {
    taxable: Number(r.refund_amount) / (1 + (r.gst_percent || 0) / 100),
    cost: r.quantity * (unitCost ?? 0),
    costKnown: unitCost !== undefined,
  };
}

export type Pnl = {
  grossSales: number;
  returns: number;
  netRevenue: number;
  cogs: number;
  grossProfit: number;
  /** null when there was no revenue to measure against */
  marginPct: number | null;
  expensesByCategory: { category: string; amount: number }[];
  totalExpenses: number;
  netProfit: number;
  /** sold lines whose batch has no recorded cost - their cost counts as 0, so margin may read high */
  unknownCostLines: number;
  billCount: number;
};

export function buildPnl(input: {
  sales: PnlLine[];
  returns: PnlLine[];
  expenses: { category: string; amount: number | string }[];
  billCount?: number;
}): Pnl {
  const grossSales = input.sales.reduce((s, l) => s + l.taxable, 0);
  const returns = input.returns.reduce((s, l) => s + l.taxable, 0);
  // Returned stock goes back on the shelf, so its cost comes out of the cost of goods sold.
  const cogs = input.sales.reduce((s, l) => s + l.cost, 0) - input.returns.reduce((s, l) => s + l.cost, 0);
  const netRevenue = grossSales - returns;
  const grossProfit = netRevenue - cogs;
  const byCat = new Map<string, number>();
  for (const e of input.expenses) byCat.set(e.category, (byCat.get(e.category) ?? 0) + Number(e.amount));
  const expensesByCategory = [...byCat.entries()]
    .map(([category, amount]) => ({ category, amount: r2(amount) }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
  const totalExpenses = r2(expensesByCategory.reduce((s, e) => s + e.amount, 0));
  return {
    grossSales: r2(grossSales),
    returns: r2(returns),
    netRevenue: r2(netRevenue),
    cogs: r2(cogs),
    grossProfit: r2(grossProfit),
    marginPct: netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 1000) / 10 : null,
    expensesByCategory,
    totalExpenses,
    netProfit: r2(grossProfit - totalExpenses),
    unknownCostLines: input.sales.filter((l) => !l.costKnown).length,
    billCount: input.billCount ?? 0,
  };
}
