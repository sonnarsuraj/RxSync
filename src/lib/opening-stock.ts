// Pure rules for the "Add opening stock" sheet: which rows count, how an expiry month becomes a date, what is refused.
// Kept free of any server/browser code so the same checks run in the form and again in the server action.

export const OPENING_STOCK_MAX_ROWS = 500;
export const OPENING_STOCK_MAX_QTY = 1_000_000;

export type OpeningStockRow = {
  medicineId: number;
  quantity: number;
  mrp: number;
  /** Purchase cost per unit, optional (only owners/accountants can see or set it). */
  cost?: number;
  /** "YYYY-MM" or "MM/YYYY"; the batch expires at the END of that month. Falls back to the sheet-wide expiry. */
  expiry?: string;
};

export type RowProblem = "badQuantity" | "badPrice" | "badExpiry" | "expired";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2027-03" or "03/2027" or "3/27"-style input -> last calendar day of that month as YYYY-MM-DD, or null if unreadable. */
export function monthEnd(raw: string | undefined | null): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  let year: number;
  let month: number;
  let m = /^(\d{4})-(\d{1,2})$/.exec(text);
  if (m) {
    year = Number(m[1]);
    month = Number(m[2]);
  } else if ((m = /^(\d{1,2})[/-](\d{4})$/.exec(text))) {
    month = Number(m[1]);
    year = Number(m[2]);
  } else if ((m = /^(\d{1,2})[/-](\d{2})$/.exec(text))) {
    month = Number(m[1]);
    year = 2000 + Number(m[2]);
  } else return null;
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(lastDay)}`;
}

/** Batch number the sheet gives every batch it creates (one per medicine, so it never collides within a medicine). */
export function openingBatchNo(todayKey: string): string {
  return `OPENING-${todayKey.replace(/-/g, "")}`;
}

export type CleanRow = { medicineId: number; quantity: number; mrp: number; cost: number; expiryDate: string };

/**
 * Validates one row. `todayKey` is the India calendar day (YYYY-MM-DD). A row that is simply empty (no quantity) is not
 * a problem: the caller skips it before getting here.
 */
export function cleanOpeningRow(
  row: OpeningStockRow,
  fallbackExpiry: string | undefined,
  todayKey: string,
  canSetCost: boolean,
): { ok: true; row: CleanRow } | { ok: false; problem: RowProblem } {
  const quantity = Number(row.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > OPENING_STOCK_MAX_QTY || !Number.isInteger(quantity)) {
    return { ok: false, problem: "badQuantity" };
  }
  const mrp = Number(row.mrp);
  // The MRP must be real: 0 would put the medicine on the counter at no price.
  if (!Number.isFinite(mrp) || mrp <= 0 || mrp > 10_000_000) return { ok: false, problem: "badPrice" };
  const cost = canSetCost && row.cost !== undefined && row.cost !== null && String(row.cost) !== "" ? Number(row.cost) : 0;
  if (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000) return { ok: false, problem: "badPrice" };
  const expiryDate = monthEnd(row.expiry) ?? monthEnd(fallbackExpiry);
  if (!expiryDate) return { ok: false, problem: "badExpiry" };
  if (expiryDate < todayKey) return { ok: false, problem: "expired" };
  return { ok: true, row: { medicineId: row.medicineId, quantity, mrp, cost, expiryDate } };
}
