// Pure helpers for Edit Bill, safe on client and server. The database
// (public.edit_sale, migration 20261009161004) is the source of truth for
// every rule and number here; these mirror it so the UI can explain why a
// bill can't be edited and preview the new totals before saving.

/** Bills before this date used the old GST-exclusive formula (brain.md). */
export const SALE_EDIT_ERA_START = "2026-07-16";

function istDateParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function ymd(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayIst(now: Date = new Date()) {
  const { year, month, day } = istDateParts(now);
  return ymd(year, month, day);
}

/** "2026-11-10" → "10/11/26" without a Date round-trip (a UTC server would shift it a day). */
export function formatYmd(ymd: string) {
  const [year, month, day] = ymd.split("-");
  return `${day}/${month}/${year.slice(2)}`;
}

const istDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "numeric",
  minute: "2-digit",
});

/** Date + time in India time regardless of where it renders (Vercel runs in UTC). */
export function formatIstDateTime(value: string | Date) {
  return istDateTimeFormatter.format(new Date(value));
}

/** Last IST date the bill can be edited: the 10th of the following month (GSTR-1 cutoff). Mirrors private.sale_edit_deadline. */
export function saleEditDeadline(saleDate: string | Date) {
  const { year, month } = istDateParts(new Date(saleDate));
  return month === 12 ? ymd(year + 1, 1, 10) : ymd(year, month + 1, 10);
}

export type SaleEditBlock = "notAllowedRole" | "notCompleted" | "hasReturns" | "oldBill" | "windowClosed";

export function getSaleEditBlock({
  role,
  status,
  saleDate,
  hasReturns,
  now = new Date(),
}: {
  role: string | null | undefined;
  status: string;
  saleDate: string;
  hasReturns: boolean;
  now?: Date;
}): SaleEditBlock | null {
  if (role !== "owner" && role !== "pharmacist") return "notAllowedRole";
  if (status !== "completed") return "notCompleted";
  if (hasReturns) return "hasReturns";
  if (new Date(saleDate) < new Date(`${SALE_EDIT_ERA_START}T00:00:00Z`)) return "oldBill";
  if (todayIst(now) > saleEditDeadline(saleDate)) return "windowClosed";
  return null;
}

export type BillLineForTotals = {
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
};

// Exact paise arithmetic. Floating point (e.g. 5.55 * 0.9) can land a hair
// below a .5-paisa boundary and round the other way from Postgres numeric,
// and a 1-paisa total mismatch makes edit_sale refuse a walk-in refund
// (amount_paid > new total). Prices/percentages carry at most 2 decimals.
const toCents = (value: number) => BigInt(Math.round(value * 100));

/** num/den rounded half away from zero — what numeric(12,2) assignment does. */
function roundDiv(num: bigint, den: bigint) {
  const negative = num < BigInt(0) !== den < BigInt(0);
  const n = num < BigInt(0) ? -num : num;
  const d = den < BigInt(0) ? -den : den;
  const q = (n * BigInt(2) + d) / (BigInt(2) * d);
  return negative ? -q : q;
}

const toRupees = (paise: bigint) => Number(paise) / 100;

const TEN = BigInt(10);
const pow10 = (exp: number) => TEN ** BigInt(exp);

/** An exact decimal: n / 10^s, with s = the value's Postgres display scale. */
type Dec = { n: bigint; s: number };

/** Postgres stores numerics as base-10000 digits; returns (weight, first digit) like numeric.c. */
function pgWeight(value: Dec) {
  const n = value.n < BigInt(0) ? -value.n : value.n;
  const intPart = n / pow10(value.s);
  if (intPart > BigInt(0)) {
    const weight = Math.floor((intPart.toString().length - 1) / 4);
    return { weight, first: intPart / pow10(4 * weight) };
  }
  if (n === BigInt(0)) return { weight: 0, first: BigInt(0) };
  // Fraction: pad to a whole number of 4-digit groups and find the first non-zero group.
  const groups = Math.ceil(value.s / 4);
  const frac = n * pow10(groups * 4 - value.s);
  const str = frac.toString().padStart(groups * 4, "0");
  for (let g = 0; g < groups; g += 1) {
    const digit = BigInt(str.slice(g * 4, g * 4 + 4));
    if (digit > BigInt(0)) return { weight: -(g + 1), first: digit };
  }
  return { weight: 0, first: BigInt(0) };
}

/**
 * a / b exactly as Postgres numeric division computes it: rounded (half away
 * from zero) to select_div_scale()'s result scale — at least 16 significant
 * digits. create_sale_return's (qty / units) and the bill-discount ratio are
 * such divisions; using the exact fraction instead disagrees by a paisa
 * whenever the true value sits exactly on a half paisa.
 */
function pgDiv(a: Dec, b: Dec): Dec {
  const wa = pgWeight(a);
  const wb = pgWeight(b);
  let qweight = wa.weight - wb.weight;
  if (wa.first <= wb.first) qweight -= 1;
  const scale = Math.min(1000, Math.max(16 - qweight * 4, a.s, b.s, 0));
  return { n: roundDiv(a.n * pow10(b.s + scale), b.n * pow10(a.s)), s: scale };
}

/** Same reverse-GST math as create_sale / edit_sale: unit prices are GST-inclusive, the bill discount shrinks tax proportionally. */
export function computeBillTotals(lines: BillLineForTotals[], discountAmount: number) {
  const BASIS = BigInt(10000); // 100% in basis points
  let gross = BigInt(0);
  let gstSum = BigInt(0); // Σ line GST in paise; CGST = SGST = gstSum / 2 before rounding
  for (const line of lines) {
    const inclusive = roundDiv(
      BigInt(line.quantity) * toCents(line.unitPrice) * (BASIS - toCents(line.discountPercent)),
      BASIS,
    );
    const taxable = roundDiv(inclusive * BASIS, BASIS + toCents(line.gstPercent));
    gross += inclusive;
    gstSum += inclusive - taxable;
  }
  const discount = toCents(Math.max(0, discountAmount));
  // Each of CGST/SGST = (gstSum / 2) * (1 - discount / gross), rounded once;
  // the ratio is a Postgres numeric division, so it's rounded the same way.
  let half: bigint;
  if (discount > BigInt(0) && gross > BigInt(0)) {
    const ratio = pgDiv({ n: discount, s: 2 }, { n: gross, s: 2 });
    half = roundDiv(gstSum * (pow10(ratio.s) - ratio.n), BigInt(2) * pow10(ratio.s));
  } else {
    half = roundDiv(gstSum, BigInt(2));
  }
  const total = gross - discount;
  const tax = half * BigInt(2);
  return {
    gross: toRupees(gross),
    discount: toRupees(discount),
    tax: toRupees(tax),
    taxable: toRupees(total - tax),
    total: toRupees(total),
  };
}

export type ReturnLine = {
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
};

export type ReturnBill = { total: number; discountAmount: number; isOldEra: boolean };

/**
 * Refund for returning `returnQty` units of a line, in rupees — the exact
 * formula create_sale_return uses: the line's full value (GST added on top
 * for pre-16-Jul bills) net of its share of the bill discount, spread over
 * paid + free units.
 */
export function returnRefundPreview(line: ReturnLine, bill: ReturnBill, returnQty: number) {
  const units = line.quantity + line.freeQuantity;
  if (returnQty <= 0 || units <= 0) return 0;
  const BASIS = BigInt(10000);
  const raw = roundDiv(BigInt(line.quantity) * toCents(line.unitPrice) * (BASIS - toCents(line.discountPercent)), BASIS);
  const full = bill.isOldEra ? roundDiv(raw * (BASIS + toCents(line.gstPercent)), BASIS) : raw;
  const discount = toCents(bill.discountAmount);
  const gross = toCents(bill.total) + discount;
  // round((qty / units) * (full * (1 - ratio)), 2) with both divisions done Postgres-style.
  const share = pgDiv({ n: BigInt(returnQty), s: 0 }, { n: BigInt(units), s: 0 });
  const ratio = gross > BigInt(0) ? pgDiv({ n: discount, s: 2 }, { n: gross, s: 2 }) : { n: BigInt(0), s: 0 };
  const refund = roundDiv(
    share.n * full * (pow10(ratio.s) - ratio.n),
    pow10(share.s) * pow10(ratio.s),
  );
  return toRupees(refund);
}
