// GST working-paper maths: registers and rate-wise summary built from the bills as stored.
// A working paper for the accountant, NOT a filed return. Pure (no I/O) so it can be unit tested.
//
// How the app stores tax (see create_sale / create_purchase):
//  - sales.subtotal = taxable value, cgst/sgst/igst_amount = tax, round_off = cash rounding,
//    total = subtotal + cgst + sgst + igst + round_off. Line prices are GST-inclusive.
//  - purchases.subtotal / cgst_amount / sgst_amount likewise; lines are inclusive unless purchases.is_gst_inclusive = false.
// Bill-level discounts shrink every line proportionally, so the rate-wise split below allocates the BILL's own taxable
// value and tax across the line rates (weights from the lines), which makes the rate table add up to the registers exactly.

const round2 = (n: number) => Math.round(n * 100) / 100;

export type SaleHeader = {
  id: number;
  sale_number: string;
  sale_date: string;
  subtotal: number | string;
  cgst_amount: number | string;
  sgst_amount: number | string;
  igst_amount?: number | string | null;
  round_off?: number | string | null;
  total: number | string;
  payment_mode: string;
  cash_portion?: number | string | null;
  customers?: { name: string; gst_number: string | null } | null;
};

export type SaleLine = {
  sale_id: number;
  quantity: number | string;
  unit_price: number | string;
  discount_percent?: number | string | null;
  gst_percent: number | string;
};

export type PurchaseHeader = {
  id: number;
  invoice_number: string | null;
  purchase_date: string;
  subtotal: number | string;
  cgst_amount: number | string;
  sgst_amount: number | string;
  total: number | string;
  is_gst_inclusive?: boolean | null;
  suppliers?: { name: string; gst_no: string | null } | null;
};

export type PurchaseLine = {
  purchase_id: number;
  quantity: number | string;
  unit_cost: number | string;
  discount_percent?: number | string | null;
  scheme_percent?: number | string | null;
  gst_percent: number | string;
};

export type Amounts = { taxable: number; cgst: number; sgst: number; igst: number };
const zero = (): Amounts => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0 });
const n = (v: unknown) => Number(v ?? 0) || 0;

/** Rate key used for tax that could not be tied to any line (a bill with no line rows). */
export const UNALLOCATED = -1;

type LineAmt = { rate: number; taxable: number; tax: number };

function saleLineAmt(l: SaleLine): LineAmt {
  const rate = n(l.gst_percent);
  const incl = n(l.quantity) * n(l.unit_price) * (1 - n(l.discount_percent) / 100);
  const taxable = incl / (1 + rate / 100);
  return { rate, taxable, tax: incl - taxable };
}

function purchaseLineAmt(l: PurchaseLine, inclusive: boolean): LineAmt {
  const rate = n(l.gst_percent);
  const base = n(l.quantity) * n(l.unit_cost) * (1 - n(l.discount_percent) / 100) * (1 - n(l.scheme_percent) / 100);
  if (inclusive) {
    const taxable = base / (1 + rate / 100);
    return { rate, taxable, tax: base - taxable };
  }
  return { rate, taxable: base, tax: base * (rate / 100) };
}

/** Spreads one bill's header taxable/tax over the rates present in its lines (weights: taxable by taxable, tax by line tax). */
function allocate(header: Amounts, lines: LineAmt[], out: Map<number, Amounts>) {
  const add = (rate: number, a: Amounts) => {
    const cur = out.get(rate) ?? zero();
    cur.taxable += a.taxable;
    cur.cgst += a.cgst;
    cur.sgst += a.sgst;
    cur.igst += a.igst;
    out.set(rate, cur);
  };
  const sumTaxable = lines.reduce((t, l) => t + l.taxable, 0);
  const sumTax = lines.reduce((t, l) => t + l.tax, 0);
  if (lines.length === 0 || sumTaxable <= 0) {
    add(UNALLOCATED, header);
    return;
  }
  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) {
    const cur = byRate.get(l.rate) ?? { taxable: 0, tax: 0 };
    cur.taxable += l.taxable;
    cur.tax += l.tax;
    byRate.set(l.rate, cur);
  }
  for (const [rate, v] of byRate) {
    const wTaxable = v.taxable / sumTaxable;
    const wTax = sumTax > 0 ? v.tax / sumTax : wTaxable;
    add(rate, {
      taxable: header.taxable * wTaxable,
      cgst: header.cgst * wTax,
      sgst: header.sgst * wTax,
      igst: header.igst * wTax,
    });
  }
}

export function salesByRate(sales: SaleHeader[], lines: SaleLine[]): Map<number, Amounts> {
  const linesBySale = new Map<number, LineAmt[]>();
  for (const l of lines) {
    const arr = linesBySale.get(l.sale_id) ?? [];
    arr.push(saleLineAmt(l));
    linesBySale.set(l.sale_id, arr);
  }
  const out = new Map<number, Amounts>();
  for (const s of sales) {
    allocate({ taxable: n(s.subtotal), cgst: n(s.cgst_amount), sgst: n(s.sgst_amount), igst: n(s.igst_amount) }, linesBySale.get(s.id) ?? [], out);
  }
  return out;
}

export type CreditNoteLine = { refund_amount: number | string; gst_percent: number | string | null; igst?: boolean };

/** Tax taken back by credit notes (sale returns), per rate. Refunds are GST-inclusive, like the bill lines. */
export function creditNotesByRate(lines: CreditNoteLine[]): Map<number, Amounts> {
  const out = new Map<number, Amounts>();
  for (const l of lines) {
    const rate = n(l.gst_percent);
    const refund = n(l.refund_amount);
    const taxable = refund / (1 + rate / 100);
    const tax = refund - taxable;
    const cur = out.get(rate) ?? zero();
    cur.taxable += taxable;
    if (l.igst) cur.igst += tax;
    else {
      cur.cgst += tax / 2;
      cur.sgst += tax / 2;
    }
    out.set(rate, cur);
  }
  return out;
}

/** sales minus credit notes, rate by rate (a rate only present in credit notes goes negative, as it should). */
export function netOfCreditNotes(sales: Map<number, Amounts>, credits: Map<number, Amounts>): Map<number, Amounts> {
  const out = new Map<number, Amounts>();
  for (const [rate, a] of sales) out.set(rate, { ...a });
  for (const [rate, c] of credits) {
    const cur = out.get(rate) ?? zero();
    out.set(rate, { taxable: cur.taxable - c.taxable, cgst: cur.cgst - c.cgst, sgst: cur.sgst - c.sgst, igst: cur.igst - c.igst });
  }
  return out;
}

export function purchasesByRate(purchases: PurchaseHeader[], lines: PurchaseLine[]): Map<number, Amounts> {
  const incl = new Map(purchases.map((p) => [p.id, p.is_gst_inclusive !== false]));
  const linesByPurchase = new Map<number, LineAmt[]>();
  for (const l of lines) {
    const arr = linesByPurchase.get(l.purchase_id) ?? [];
    arr.push(purchaseLineAmt(l, incl.get(l.purchase_id) ?? true));
    linesByPurchase.set(l.purchase_id, arr);
  }
  const out = new Map<number, Amounts>();
  for (const p of purchases) {
    allocate({ taxable: n(p.subtotal), cgst: n(p.cgst_amount), sgst: n(p.sgst_amount), igst: 0 }, linesByPurchase.get(p.id) ?? [], out);
  }
  return out;
}

export type RateRow = {
  rate: number; // UNALLOCATED (-1) when no line rate is known
  salesTaxable: number;
  salesCgst: number;
  salesSgst: number;
  salesIgst: number;
  purchaseTaxable: number;
  purchaseCgst: number;
  purchaseSgst: number;
};

export type GstSummary = {
  rows: RateRow[];
  totals: Omit<RateRow, "rate">;
  outputTax: number;
  inputTax: number;
  /** output - input. Positive = payable, negative = input credit to carry forward. */
  netPayable: number;
};

export function buildSummary(sales: Map<number, Amounts>, purchases: Map<number, Amounts>): GstSummary {
  const rates = [...new Set([...sales.keys(), ...purchases.keys()])].sort((a, b) => (a === UNALLOCATED ? 1 : b === UNALLOCATED ? -1 : a - b));
  const rows: RateRow[] = rates.map((rate) => {
    const s = sales.get(rate) ?? zero();
    const p = purchases.get(rate) ?? zero();
    return {
      rate,
      salesTaxable: round2(s.taxable),
      salesCgst: round2(s.cgst),
      salesSgst: round2(s.sgst),
      salesIgst: round2(s.igst),
      purchaseTaxable: round2(p.taxable),
      purchaseCgst: round2(p.cgst),
      purchaseSgst: round2(p.sgst),
    };
  });
  const totals = rows.reduce(
    (t, r) => ({
      salesTaxable: t.salesTaxable + r.salesTaxable,
      salesCgst: t.salesCgst + r.salesCgst,
      salesSgst: t.salesSgst + r.salesSgst,
      salesIgst: t.salesIgst + r.salesIgst,
      purchaseTaxable: t.purchaseTaxable + r.purchaseTaxable,
      purchaseCgst: t.purchaseCgst + r.purchaseCgst,
      purchaseSgst: t.purchaseSgst + r.purchaseSgst,
    }),
    { salesTaxable: 0, salesCgst: 0, salesSgst: 0, salesIgst: 0, purchaseTaxable: 0, purchaseCgst: 0, purchaseSgst: 0 },
  );
  for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] = round2(totals[k]);
  const outputTax = round2(totals.salesCgst + totals.salesSgst + totals.salesIgst);
  const inputTax = round2(totals.purchaseCgst + totals.purchaseSgst);
  return { rows, totals, outputTax, inputTax, netPayable: round2(outputTax - inputTax) };
}

// ------------------------------------------------------------------------------------------------ registers

const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const SALES_CSV_HEADER = ["Invoice no", "Date", "Customer", "Customer GSTIN", "Taxable value", "CGST", "SGST", "IGST", "Round off", "Total", "Payment mode"];
export const PURCHASE_CSV_HEADER = ["Supplier", "Supplier GSTIN", "Bill no", "Date", "Taxable value", "CGST", "SGST", "Total GST", "Total"];
export const RATE_CSV_HEADER = ["GST rate %", "Sales taxable", "Sales CGST", "Sales SGST", "Sales IGST", "Purchase taxable", "Purchase CGST", "Purchase SGST"];

const money = (v: unknown) => n(v).toFixed(2);
const gstin = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, "").toUpperCase();

function payLabel(s: Pick<SaleHeader, "payment_mode" | "cash_portion">): string {
  return s.payment_mode === "upi" && n(s.cash_portion) > 0 ? "cash + upi" : s.payment_mode;
}

export function salesRegisterRows(sales: SaleHeader[]): (string | number)[][] {
  return [...sales]
    .sort((a, b) => (a.sale_date < b.sale_date ? -1 : a.sale_date > b.sale_date ? 1 : a.id - b.id))
    .map((s) => [
      s.sale_number,
      istDay(s.sale_date),
      s.customers?.name ?? "Walk-in",
      gstin(s.customers?.gst_number),
      money(s.subtotal),
      money(s.cgst_amount),
      money(s.sgst_amount),
      money(s.igst_amount),
      money(s.round_off),
      money(s.total),
      payLabel(s),
    ]);
}

export function purchaseRegisterRows(purchases: PurchaseHeader[]): (string | number)[][] {
  return [...purchases]
    .sort((a, b) => (a.purchase_date < b.purchase_date ? -1 : a.purchase_date > b.purchase_date ? 1 : a.id - b.id))
    .map((p) => [
      p.suppliers?.name ?? "",
      gstin(p.suppliers?.gst_no),
      p.invoice_number ?? "",
      p.purchase_date,
      money(p.subtotal),
      money(p.cgst_amount),
      money(p.sgst_amount),
      money(n(p.cgst_amount) + n(p.sgst_amount)),
      money(p.total),
    ]);
}

export function rateCsvRows(summary: GstSummary): (string | number)[][] {
  const label = (r: number) => (r === UNALLOCATED ? "unallocated" : String(r));
  const body = summary.rows.map((r) => [label(r.rate), money(r.salesTaxable), money(r.salesCgst), money(r.salesSgst), money(r.salesIgst), money(r.purchaseTaxable), money(r.purchaseCgst), money(r.purchaseSgst)]);
  const t = summary.totals;
  return [...body, ["Total", money(t.salesTaxable), money(t.salesCgst), money(t.salesSgst), money(t.salesIgst), money(t.purchaseTaxable), money(t.purchaseCgst), money(t.purchaseSgst)]];
}

export type RegisterTotals = { count: number; taxable: number; cgst: number; sgst: number; igst: number; total: number };
export function salesTotals(sales: SaleHeader[]): RegisterTotals {
  const t = { count: sales.length, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
  for (const s of sales) {
    t.taxable += n(s.subtotal);
    t.cgst += n(s.cgst_amount);
    t.sgst += n(s.sgst_amount);
    t.igst += n(s.igst_amount);
    t.total += n(s.total);
  }
  return { count: t.count, taxable: round2(t.taxable), cgst: round2(t.cgst), sgst: round2(t.sgst), igst: round2(t.igst), total: round2(t.total) };
}
export function purchaseTotals(purchases: PurchaseHeader[]): RegisterTotals {
  const t = { count: purchases.length, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
  for (const p of purchases) {
    t.taxable += n(p.subtotal);
    t.cgst += n(p.cgst_amount);
    t.sgst += n(p.sgst_amount);
    t.total += n(p.total);
  }
  return { count: t.count, taxable: round2(t.taxable), cgst: round2(t.cgst), sgst: round2(t.sgst), igst: 0, total: round2(t.total) };
}
