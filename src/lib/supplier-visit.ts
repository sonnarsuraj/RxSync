/**
 * Pure grouping & formatting helpers for the "Salesman visit" (/dashboard/suppliers/[id]/visit) screen.
 */

import { daysBetween } from "./supplier-return";

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export type VisitPurchase = {
  id: number;
  purchaseDate: string;
  total: number;
  amountPaid: number;
};

export type VisitPayableSummary = {
  outstanding: number;
  unpaidCount: number;
  oldestUnpaidDate: string | null;
  overdueDays: number;
  isOverdue: boolean;
};

export function summarizeSupplierPayable(input: {
  payableBalance: number;
  creditDays: number | null;
  todayYmd: string;
  purchases: VisitPurchase[];
}): VisitPayableSummary {
  const unpaid = input.purchases
    .filter((p) => p.total - p.amountPaid > 0.01)
    .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
  const oldestUnpaidDate = unpaid[0]?.purchaseDate ?? null;
  let overdueDays = 0;
  if (oldestUnpaidDate && input.creditDays && input.creditDays > 0) {
    const age = daysBetween(oldestUnpaidDate, input.todayYmd);
    if (age !== null && age > input.creditDays) {
      overdueDays = age - input.creditDays;
    }
  }
  return {
    outstanding: round2(input.payableBalance),
    unpaidCount: unpaid.length,
    oldestUnpaidDate,
    overdueDays,
    isOverdue: overdueDays > 0,
  };
}

export type VisitBatchInput = {
  batchId: number;
  medicineId: number;
  medicineName: string;
  batchNo: string | null;
  expiryDate: string | null;
  quantityOnHand: number;
  purchasePrice: number | null;
  lastSupplierId: number | null;
};

export type VisitExpiringBatch = {
  batchId: number;
  medicineId: number;
  medicineName: string;
  batchNo: string | null;
  expiryDate: string;
  daysLeft: number;
  quantity: number;
  costValue: number | null;
};

export function pickSupplierExpiringBatches(input: {
  supplierId: number;
  todayYmd: string;
  batches: VisitBatchInput[];
  horizonDays?: number;
}): { items: VisitExpiringBatch[]; totalQty: number; totalCostValue: number | null } {
  const horizon = input.horizonDays ?? 90;
  const items: VisitExpiringBatch[] = [];

  for (const b of input.batches) {
    if (b.lastSupplierId !== input.supplierId || b.quantityOnHand <= 0 || !b.expiryDate) continue;
    const days = daysBetween(input.todayYmd, b.expiryDate);
    if (days === null || days > horizon) continue;
    const costValue = b.purchasePrice != null && b.purchasePrice > 0 ? round2(b.quantityOnHand * b.purchasePrice) : null;
    items.push({
      batchId: b.batchId,
      medicineId: b.medicineId,
      medicineName: b.medicineName,
      batchNo: b.batchNo,
      expiryDate: b.expiryDate,
      daysLeft: days,
      quantity: b.quantityOnHand,
      costValue,
    });
  }

  items.sort((a, b) => a.daysLeft - b.daysLeft || a.medicineName.localeCompare(b.medicineName));
  const totalQty = items.reduce((s, i) => s + i.quantity, 0);
  const allHaveCost = items.length > 0 && items.every((i) => i.costValue !== null);
  const totalCostValue = allHaveCost ? round2(items.reduce((s, i) => s + (i.costValue ?? 0), 0)) : null;

  return { items, totalQty, totalCostValue };
}

export type VisitDeadStockItem = {
  medicineId: number;
  medicineName: string;
  unitLabel: string;
  quantityOnHand: number;
  costValue: number | null;
};

export function pickSupplierNotSelling(input: {
  supplierId: number;
  batches: VisitBatchInput[];
  soldLast60DaysMedicineIds: Set<number>;
  unitByMedicine: Map<number, string>;
}): { items: VisitDeadStockItem[]; totalQty: number; totalCostValue: number | null } {
  const byMed = new Map<number, { name: string; qty: number; cost: number; allCost: boolean }>();

  for (const b of input.batches) {
    if (b.lastSupplierId !== input.supplierId || b.quantityOnHand <= 0) continue;
    if (input.soldLast60DaysMedicineIds.has(b.medicineId)) continue;
    const prev = byMed.get(b.medicineId) ?? { name: b.medicineName, qty: 0, cost: 0, allCost: true };
    prev.qty += b.quantityOnHand;
    if (b.purchasePrice != null && b.purchasePrice > 0) {
      prev.cost += b.quantityOnHand * b.purchasePrice;
    } else {
      prev.allCost = false;
    }
    byMed.set(b.medicineId, prev);
  }

  const items: VisitDeadStockItem[] = [...byMed.entries()]
    .map(([medicineId, v]) => ({
      medicineId,
      medicineName: v.name,
      unitLabel: input.unitByMedicine.get(medicineId) ?? "unit",
      quantityOnHand: v.qty,
      costValue: v.allCost ? round2(v.cost) : null,
    }))
    .sort((a, b) => b.quantityOnHand - a.quantityOnHand || a.medicineName.localeCompare(b.medicineName));

  const totalQty = items.reduce((s, i) => s + i.quantityOnHand, 0);
  const allCost = items.length > 0 && items.every((i) => i.costValue !== null);
  const totalCostValue = allCost ? round2(items.reduce((s, i) => s + (i.costValue ?? 0), 0)) : null;
  return { items, totalQty, totalCostValue };
}

export function buildSupplierOrderWhatsAppText(input: {
  storeName: string;
  supplierName: string;
  items: { name: string; qty: number; unitLabel: string }[];
}): string {
  const lines = input.items.map((i, idx) => `${idx + 1}. ${i.name} — ${i.qty} ${i.unitLabel}`);
  return `Namaste ${input.supplierName},\nOrder from ${input.storeName}:\n${lines.join("\n")}\nPlease confirm availability.`;
}
