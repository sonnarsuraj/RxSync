// "Needs review" items for the daily digest. Pure: takes today's bills (and an optional day-close), returns flags.

export const HIGH_DISCOUNT_PCT = 25;

export type AnomalyBill = {
  id: number;
  sale_number: string;
  status: string;
  subtotal: number | string;
  cgst_amount?: number | string | null;
  sgst_amount?: number | string | null;
  igst_amount?: number | string | null;
  discount_amount: number | string;
  total: number | string;
  /** Biggest per-item discount % on the bill (sale_items.discount_percent); the bill-level discount_amount does not include these. */
  max_line_discount_pct?: number | string | null;
  edit_count?: number | null;
  last_edited_at?: string | null;
  cancelled_at?: string | null;
};

export type CashVariance = { date: string; expected: number; counted: number };

export type AnomalyKind = "high_discount" | "cancelled" | "edited" | "cash_variance";

export type Anomaly = {
  kind: AnomalyKind;
  saleId?: number;
  saleNumber?: string;
  /** high_discount: the discount %; cancelled/edited: the bill total; cash_variance: counted - expected. */
  value: number;
  /** high_discount only: the discount in rupees. */
  amount?: number;
};

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Bill-level discount as a percentage of the bill value BEFORE the discount. The stored subtotal and tax are already
 * after the discount, so the value before it is what the customer paid plus what was taken off (total + discount).
 * 0 when the bill has no value.
 */
export function discountPercent(bill: Pick<AnomalyBill, "total" | "discount_amount">): number {
  const gross = num(bill.total) + num(bill.discount_amount);
  if (gross <= 0 || num(bill.discount_amount) <= 0) return 0;
  return r1((num(bill.discount_amount) / gross) * 100);
}

export function detectAnomalies(input: {
  bills: AnomalyBill[];
  cashVariance?: CashVariance | null;
  discountThresholdPct?: number;
  /** Variances smaller than this (in rupees, either direction) are ignored as rounding. */
  cashTolerance?: number;
}): Anomaly[] {
  const threshold = input.discountThresholdPct ?? HIGH_DISCOUNT_PCT;
  const out: Anomaly[] = [];
  for (const b of input.bills) {
    if (b.status === "cancelled") {
      out.push({ kind: "cancelled", saleId: b.id, saleNumber: b.sale_number, value: r2(num(b.total)) });
      continue;
    }
    const billPct = discountPercent(b);
    const linePct = r1(num(b.max_line_discount_pct));
    if (Math.max(billPct, linePct) > threshold) {
      // Bill-level discount: we know the rupees. Item-level only: say the % (the rupee amount is not on the bill row).
      if (billPct >= linePct) out.push({ kind: "high_discount", saleId: b.id, saleNumber: b.sale_number, value: billPct, amount: r2(num(b.discount_amount)) });
      else out.push({ kind: "high_discount", saleId: b.id, saleNumber: b.sale_number, value: linePct });
    }
    if (num(b.edit_count) > 0) {
      out.push({ kind: "edited", saleId: b.id, saleNumber: b.sale_number, value: r2(num(b.total)) });
    }
  }
  const cv = input.cashVariance;
  if (cv) {
    const diff = r2(cv.counted - cv.expected);
    if (Math.abs(diff) > (input.cashTolerance ?? 1)) out.push({ kind: "cash_variance", value: diff });
  }
  const order: Record<AnomalyKind, number> = { cash_variance: 0, high_discount: 1, cancelled: 2, edited: 3 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || Math.abs(b.value) - Math.abs(a.value));
}
