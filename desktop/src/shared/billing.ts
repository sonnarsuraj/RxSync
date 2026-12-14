import { isExpiredIST, todayKeyIST } from './dates.ts';
import type { SnapshotBatch } from './types.ts';

export type PaymentMode = 'cash' | 'card' | 'upi' | 'credit';

export interface BillLineInput {
  medicineId: number;
  batchId: number;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  mrp: number;
  discountPercent: number;
  gstPercent: number;
}

export interface BillTotals {
  grossTotal: number;
  discountAmount: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
  roundOff: number;
  payable: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * A rate never above the batch MRP (MRP <= 0 means no cap), matching `capAtMrp` and `create_sale`.
 */
export function capAtMrp(price: number, mrp: number): number {
  return mrp > 0 && price > mrp ? mrp : price;
}

/**
 * Validates a counter rate override: must be > 0, <= batch MRP (when MRP > 0),
 * and not below purchase cost for staff roles.
 */
export function validateLineRate(opts: {
  rate: number;
  mrp: number;
  discountPercent: number;
  purchasePrice: number;
  canSellBelowCost: boolean;
  /** GST % of the medicine and whether the batch cost includes GST (unknown = includes), as create_sale compares. */
  gstPercent?: number;
  costIncludesGst?: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(opts.rate) || opts.rate <= 0 || opts.rate >= 1e9) {
    return { ok: false, reason: 'Rate must be greater than zero.' };
  }
  if (opts.mrp > 0 && opts.rate > opts.mrp) {
    return {
      ok: false,
      reason: `Rate cannot exceed MRP (₹${opts.mrp.toFixed(2)}).`,
    };
  }
  if (!opts.canSellBelowCost && opts.purchasePrice > 0) {
    // Same comparison as create_sale: a GST-exclusive cost is compared with the rate without GST.
    const divisor =
      opts.costIncludesGst === false ? 1 + (opts.gstPercent ?? 0) / 100 : 1;
    const netSelling = (opts.rate * (1 - opts.discountPercent / 100)) / divisor;
    if (netSelling < opts.purchasePrice - 0.005) {
      return { ok: false, reason: 'Staff cannot sell below purchase cost.' };
    }
  }
  return { ok: true };
}

/**
 * Picks sellable batches in FEFO order (earliest expiry first, skipping expired by India date).
 */
export function pickFefoBatches(
  batches: SnapshotBatch[],
  neededTotalQty: number,
  now = new Date(),
): { allocations: { batch: SnapshotBatch; qty: number }[]; shortQty: number } {
  const sellable = batches
    .filter((b) => b.quantity_on_hand > 0 && !isExpiredIST(b.expiry_date, now))
    .slice()
    .sort((a, b) => {
      const cmp = a.expiry_date.localeCompare(b.expiry_date);
      return cmp !== 0 ? cmp : a.id - b.id;
    });

  let remaining = neededTotalQty;
  const allocations: { batch: SnapshotBatch; qty: number }[] = [];

  for (const batch of sellable) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantity_on_hand, remaining);
    if (take > 0) {
      allocations.push({ batch, qty: take });
      remaining -= take;
    }
  }

  return { allocations, shortQty: Math.max(0, remaining) };
}

/**
 * Matches `public.create_sale` (migration 20261207130000_block_staff_below_cost.sql) line-by-line:
 * - Prices are GST-inclusive
 * - Free quantity deducts stock only, zero revenue
 * - Taxable/GST back-calculated per line, CGST/SGST scaled by checkout discount, rounded at end
 * - Cash round-off applies only when `roundCash && paymentMode === 'cash'`
 */
export function calculateBillTotals(
  lines: BillLineInput[],
  discountAmount: number,
  paymentMode: PaymentMode,
  roundCash: boolean,
): BillTotals {
  let grossTotal = 0;
  let cgstAcc = 0;
  let sgstAcc = 0;

  for (const line of lines) {
    const lineTotal = round2(
      line.quantity * round2(line.unitPrice) * (1 - line.discountPercent / 100),
    );
    const lineTaxable = round2(lineTotal / (1 + line.gstPercent / 100));
    const lineGst = round2(lineTotal - lineTaxable);

    cgstAcc += lineGst / 2;
    sgstAcc += lineGst / 2;
    grossTotal = round2(grossTotal + lineTotal);
  }

  const clampedDiscount = Math.min(
    Math.max(0, round2(discountAmount)),
    grossTotal,
  );
  if (clampedDiscount > 0 && grossTotal > 0) {
    const discountRatio = clampedDiscount / grossTotal;
    cgstAcc *= 1 - discountRatio;
    sgstAcc *= 1 - discountRatio;
  }

  const total = round2(grossTotal - clampedDiscount);
  const cgst = round2(cgstAcc);
  const sgst = round2(sgstAcc);
  const subtotal = round2(total - cgst - sgst);

  const roundOff =
    roundCash && paymentMode === 'cash' ? round2(Math.round(total) - total) : 0;
  const payable = round2(total + roundOff);

  return {
    grossTotal,
    discountAmount: clampedDiscount,
    subtotal,
    cgst,
    sgst,
    total,
    roundOff,
    payable,
  };
}

/**
 * Formats an offline counter invoice number: `INV-D<deviceNo>-YYYYMMDD-NNNN`.
 */
export function formatOfflineInvoiceNo(
  deviceNo: number,
  dateIst: string,
  seq: number,
): string {
  const yyyymmdd = dateIst.replace(/-/g, '');
  const padded = String(seq).padStart(4, '0');
  return `INV-D${deviceNo}-${yyyymmdd}-${padded}`;
}

/**
 * Allocates the next daily sequence number for `todayKeyIST(now)` in a plain counter store.
 * Mirrors the SQLite `daily_counters` transaction logic so it can be unit tested directly.
 */
export function allocateDailySequence(
  counters: Map<string, number>,
  now = new Date(),
): { dateIst: string; seq: number } {
  const dateIst = todayKeyIST(now);
  const next = (counters.get(dateIst) ?? 0) + 1;
  counters.set(dateIst, next);
  return { dateIst, seq: next };
}
