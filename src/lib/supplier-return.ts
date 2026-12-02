// Return to Supplier: which in-stock batches to offer, grouped the way a store sends goods back to a distributor, and
// the default credit per unit. Pure (used by the page and its tests); create_supplier_return in the database is what
// actually values and records a return.

export type ReturnReason = "expired" | "near_expiry" | "non_moving" | "other";

export type ReturnCandidate = {
  batchId: number;
  medicineId: number;
  name: string;
  company: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  daysToExpiry: number | null;
  quantity: number;
  /** Default credit per unit: net cost + GST, rounded; null when the batch has no recorded cost. */
  unitCredit: number | null;
  category: ReturnReason;
  /** The supplier this medicine was last bought from, if any (to show "this supplier's items"). */
  lastSupplierId: number | null;
};

export const NEAR_EXPIRY_DAYS = 90;
export const NON_MOVING_DAYS = 90;

/** Net cost (GST-exclusive) + GST, to paise. Same basis as create_supplier_return's default. */
export function defaultUnitCredit(cost: number | null | undefined, gstPercent: number | null | undefined): number | null {
  if (cost === null || cost === undefined || !Number.isFinite(Number(cost))) return null;
  return Math.round(Number(cost) * (1 + Number(gstPercent ?? 0) / 100) * 100) / 100;
}

/**
 * Expired (past expiry) → near expiry (within NEAR_EXPIRY_DAYS) → non-moving (not sold in NON_MOVING_DAYS) → other.
 * A batch is in exactly one group, the first that applies.
 */
export function classifyBatch(daysToExpiry: number | null, soldRecently: boolean): ReturnReason {
  if (daysToExpiry !== null && daysToExpiry < 0) return "expired";
  if (daysToExpiry !== null && daysToExpiry <= NEAR_EXPIRY_DAYS) return "near_expiry";
  if (!soldRecently) return "non_moving";
  return "other";
}

/** Whole days from the India date `today` (YYYY-MM-DD) to `expiry`; negative = already expired. */
export function daysBetween(today: string, expiry: string | null): number | null {
  if (!expiry) return null;
  const a = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${expiry.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

export function buildCandidates(input: {
  today: string;
  batches: { id: number; medicine_id: number; batch_no: string | null; expiry_date: string | null; quantity_on_hand: number; purchase_price?: number | null }[];
  medicines: Map<number, { name: string; gst: number; company: string | null }>;
  soldMedicineIds: Set<number>;
  /** Supplier of the purchase that brought in this exact batch. */
  supplierByBatch: Map<number, number>;
  /** Fallback: the supplier the medicine was last bought from. */
  lastSupplierByMedicine: Map<number, number>;
}): ReturnCandidate[] {
  return input.batches
    .filter((b) => Number(b.quantity_on_hand) > 0)
    .map((b) => {
      const batchId = Number(b.id);
      const medicineId = Number(b.medicine_id);
      const med = input.medicines.get(medicineId);
      const days = daysBetween(input.today, b.expiry_date);
      return {
        batchId,
        medicineId,
        name: med?.name ?? "",
        company: med?.company ?? null,
        batchNo: b.batch_no,
        expiryDate: b.expiry_date,
        daysToExpiry: days,
        quantity: Number(b.quantity_on_hand),
        unitCredit: defaultUnitCredit(b.purchase_price, med?.gst),
        category: classifyBatch(days, input.soldMedicineIds.has(medicineId)),
        lastSupplierId: input.supplierByBatch.get(batchId) ?? input.lastSupplierByMedicine.get(medicineId) ?? null,
      };
    })
    .sort((a, b) => (a.daysToExpiry ?? 1e9) - (b.daysToExpiry ?? 1e9) || a.name.localeCompare(b.name));
}

/** Line credit = quantity × credit per unit, to paise (as the database stores it). */
export function lineCredit(quantity: number, unitCredit: number): number {
  return Math.round(quantity * Math.round(unitCredit * 100)) / 100;
}
