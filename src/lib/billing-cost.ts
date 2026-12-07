/**
 * Pure counter helpers for Phase 2:
 * 1) Below-cost detection (comparing GST-exclusive net selling rate against batch purchase_price).
 * 2) Last-rate lookup selection for a selected customer.
 */

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export type BelowCostLineInput = {
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
  quantity: number;
  purchasePrice: number | null | undefined;
  /** Optional pack divisor when purchasePrice is per pack and unitPrice is per loose unit; defaults to 1. */
  packSize?: number | null;
};

export type BelowCostLineResult = {
  isBelowCost: boolean;
  lossPerUnit: number;
  totalLoss: number;
};

export function computeBelowCostLine(input: BelowCostLineInput): BelowCostLineResult {
  const rawCost = input.purchasePrice;
  if (rawCost == null || !Number.isFinite(Number(rawCost)) || Number(rawCost) <= 0) {
    return { isBelowCost: false, lossPerUnit: 0, totalLoss: 0 };
  }
  const divisor = input.packSize && input.packSize > 1 ? input.packSize : 1;
  const costPerUnit = Number(rawCost) / divisor;
  const netInclusive = Math.max(0, input.unitPrice * (1 - (input.discountPercent || 0) / 100));
  const sellingTaxable = netInclusive / (1 + (input.gstPercent || 0) / 100);
  const diff = costPerUnit - sellingTaxable;
  if (diff <= 0.005) {
    return { isBelowCost: false, lossPerUnit: 0, totalLoss: 0 };
  }
  const lossPerUnit = round2(diff);
  const totalLoss = round2(diff * Math.max(0, input.quantity));
  return { isBelowCost: true, lossPerUnit, totalLoss };
}

export function summarizeBelowCostCart(lines: BelowCostLineInput[]): { count: number; totalLoss: number } {
  let count = 0;
  let totalLoss = 0;
  for (const line of lines) {
    const res = computeBelowCostLine(line);
    if (res.isBelowCost) {
      count += 1;
      totalLoss += res.totalLoss;
    }
  }
  return { count, totalLoss: round2(totalLoss) };
}

export type CustomerSaleHistoryRow = {
  medicineId: number;
  unitPrice: number;
  saleDate: string;
  saleId: number;
  status: string;
};

export type LastCustomerRate = {
  unitPrice: number;
  saleDate: string;
};

/** Picks the most recent completed sale rate per medicine for a customer. */
export function pickLatestCustomerRates(rows: CustomerSaleHistoryRow[]): Map<number, LastCustomerRate> {
  const sorted = [...rows]
    .filter((r) => r.status === "completed" && r.unitPrice > 0)
    .sort((a, b) => Date.parse(b.saleDate) - Date.parse(a.saleDate) || b.saleId - a.saleId);
  const out = new Map<number, LastCustomerRate>();
  for (const row of sorted) {
    if (!out.has(row.medicineId)) {
      out.set(row.medicineId, { unitPrice: round2(row.unitPrice), saleDate: row.saleDate });
    }
  }
  return out;
}
