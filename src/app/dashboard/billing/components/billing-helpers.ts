// Pure helpers for the billing counter UI (no React, no network), so the rules can be tested on their own.

/** Batches expiring within this many days are flagged on the bill. */
export const NEAR_EXPIRY_DAYS = 60;

const DAY_MS = 86_400_000;

/** Whole days from `todayYmd` to `expiryYmd` (both YYYY-MM-DD). Negative once expired, 0 on the day itself. */
export function daysUntil(expiryYmd: string, todayYmd: string): number {
  const a = Date.parse(`${expiryYmd}T00:00:00Z`);
  const b = Date.parse(`${todayYmd}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.round((a - b) / DAY_MS);
}

export type ExpiryState = "expired" | "urgent" | "soon" | "ok";

/** expired: past; urgent: within 30 days; soon: within 60 days; ok: later. */
export function expiryState(days: number): ExpiryState {
  if (days < 0) return "expired";
  if (days <= 30) return "urgent";
  if (days <= NEAR_EXPIRY_DAYS) return "soon";
  return "ok";
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Note amounts a customer is likely to hand over for a bill of `total`: the next 50, next 100 and next 500 above
 * the bill (e.g. 542 -> 550, 600, 1000). Only amounts above the bill; duplicates dropped; at most three.
 * The "exact" chip is separate.
 */
export function tenderSuggestions(total: number): number[] {
  if (!(total > 0)) return [];
  const out: number[] = [];
  for (const step of [50, 100, 500, 1000]) {
    const v = Math.ceil(total / step) * step;
    if (v > total && !out.includes(v)) out.push(v);
    if (out.length === 3) break;
  }
  return out;
}

/** "1 strip + 4 tablets", "3 tablets", "2 strips" — how a quantity (in base units) splits over the pack size. */
export function packBreakdown(
  quantity: number,
  packSize: number,
  unit: string,
  packUnit: string,
  plural: (n: number, word: string) => string = (n, w) => (n === 1 ? w : `${w}s`),
): string {
  if (!(packSize > 1)) return `${quantity} ${plural(quantity, unit)}`;
  const packs = Math.floor(quantity / packSize);
  const rest = quantity % packSize;
  if (packs === 0) return `${quantity} ${plural(quantity, unit)}`;
  if (rest === 0) return `${packs} ${plural(packs, packUnit)}`;
  return `${packs} ${plural(packs, packUnit)} + ${rest} ${plural(rest, unit)}`;
}

export type DoctorSuggestion = { name: string; regNo: string };

/**
 * The prescribers a store sees most, from its recent bills: most frequent first, ties broken by who appeared most
 * recently (rows are expected newest first). Names compare case/space-insensitively; the registration number kept is
 * the latest non-empty one for that name.
 */
export function topDoctors(rows: { doctor_name: string | null; doctor_reg_no: string | null }[], limit = 4): DoctorSuggestion[] {
  const byKey = new Map<string, { name: string; regNo: string; count: number; first: number }>();
  rows.forEach((row, index) => {
    const name = (row.doctor_name ?? "").trim().replace(/\s+/g, " ");
    if (!name) return;
    const key = name.toLowerCase();
    const reg = (row.doctor_reg_no ?? "").trim();
    const cur = byKey.get(key);
    if (cur) {
      cur.count += 1;
      if (!cur.regNo && reg) cur.regNo = reg;
    } else {
      byKey.set(key, { name, regNo: reg, count: 1, first: index });
    }
  });
  return [...byKey.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, limit)
    .map(({ name, regNo }) => ({ name, regNo }));
}

export type CreditStatus = {
  /** Balance after this bill is added, if all of it goes on credit. */
  after: number;
  /** True when a limit is set and `after` exceeds it. */
  overLimit: boolean;
  hasLimit: boolean;
};

/** Whether putting `billOnCredit` on a customer's udhaar takes them past their credit limit (a limit of 0/null means none). */
export function creditStatus(balance: number, limit: number | null, billOnCredit: number): CreditStatus {
  const after = round2(balance + billOnCredit);
  const hasLimit = limit !== null && limit > 0;
  return { after, hasLimit, overLimit: hasLimit && after > (limit as number) };
}
