import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { getStartOfTodayIST } from "@/lib/date-utils"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Validates a `?next=` redirect target from login. A bare `startsWith("/")`
// check still passes a protocol-relative URL like "//evil.com" or "/\evil.com"
// (browsers normalize a leading backslash to a slash) — either resolves against
// the current scheme, so a crafted /login?next=//evil.com link would send a user
// off-site right after they authenticate. Requiring a single leading slash not
// followed by another slash or backslash keeps the target a same-origin path.
export function isSafeRedirectPath(path: unknown): path is string {
  return typeof path === "string" && path.startsWith("/") && !/^\/[\\/]/.test(path)
}

// Shared by every report page's date-range filter (reports, gross-profit,
// ledger, daily-collection) — was byte-for-byte copy-pasted 4 times before
// this, differing only in defaultDays (7 vs 1), risking a fix (e.g. a
// timezone edge case) landing in some copies and silently not others.
// searchParams is the loose `{ [key: string]: string | string[] | undefined }`
// shape every one of those pages' props already declares.
export function resolveDateRange(
  searchParams: { from?: unknown; to?: unknown; days?: unknown },
  defaultDays: number,
): { startDate: Date; endDate: Date; validDays: number } {
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined

  let startDate: Date
  let endDate: Date
  let validDays: number

  if (fromParam && toParam) {
    startDate = new Date(`${fromParam}T00:00:00.000Z`)
    endDate = new Date(`${toParam}T23:59:59.999Z`)
    const diffMs = endDate.getTime() - startDate.getTime()
    validDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
  } else {
    const days = searchParams.days ? parseInt(searchParams.days as string, 10) : defaultDays
    validDays = isNaN(days) || days <= 0 ? defaultDays : days
    endDate = new Date()
    startDate = getStartOfTodayIST()
    startDate.setDate(startDate.getDate() - (validDays - 1))
  }

  return { startDate, endDate, validDays }
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
})

const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
})

const shortDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "numeric",
  minute: "2-digit",
})

export function formatCurrency(value: number) {
  return inrFormatter.format(value)
}

// Matches Postgres's `round(numeric, 2)` (round-half-away-from-zero, in
// both directions) — used wherever a client-side preview needs to
// reproduce a server RPC's exact rounding order (e.g. rounding CGST/SGST
// separately before deriving subtotal by subtraction, the same way
// create_sale does) rather than just rounding the final displayed number,
// which can land on a different paisa.
//
// Two float pitfalls, both confirmed via a 20,000-case fuzz test against a
// hand-rolled Postgres `numeric` simulation before landing on this exact
// shape:
// 1. `Math.round` rounds negative .5 values toward +Infinity (i.e. toward
//    zero), not away from it — the sign is split out and reapplied around
//    the rounding step to correct that.
// 2. IEEE754 doubles can't exactly represent most base-10 fractions (e.g.
//    a chain of `*`/`/` that should land exactly on 19.635 is often
//    actually stored as 19.634999999999998), so a raw `value * 100` can
//    miss the .xx5 tie Postgres's exact-decimal `numeric` type rounds
//    correctly. `toFixed(8)` — one decimal digit further than any real
//    money calculation chain here needs — snaps that accumulated noise
//    back to the intended decimal before the tie-breaking rounding runs.
export function round2(value: number) {
  const cleaned = Number(value.toFixed(8))
  const sign = cleaned < 0 ? -1 : 1
  return sign * (Math.round(Math.abs(cleaned) * 100 + Number.EPSILON) / 100)
}

export function formatDate(value: Date | string | number) {
  return shortDateFormatter.format(new Date(value))
}

export function formatDateTime(value: Date | string | number) {
  return shortDateTimeFormatter.format(new Date(value))
}

export function formatOptionalText(value: string | null | undefined, fallback = "—") {
  const normalized = value?.trim()
  return normalized ? normalized : fallback
}

/** Renders a flat stock count as "N unit in stock (M box + R unit)" when the
 * medicine has a secondary/outer pack size on file — e.g. "52 tablet in stock
 * (5 strip + 2 tablet)". Falls back to a plain count when there's no pack
 * info, or the stock on hand is less than one full pack. */
export function formatStockWithPacks(
  availableStock: number,
  medicine: { unit_label: string; secondary_pack_size?: number | null; secondary_unit_label?: string | null },
): string {
  const packSize = medicine.secondary_pack_size
  const packLabel = medicine.secondary_unit_label
  const unitLabel = medicine.unit_label || "units"
  if (!packSize || packSize <= 1 || !packLabel || availableStock < packSize) {
    return `${availableStock} ${unitLabel} in stock`
  }
  const boxes = Math.floor(availableStock / packSize)
  const remainder = availableStock % packSize
  const breakdown = remainder > 0 ? `${boxes} ${packLabel} + ${remainder} ${unitLabel}` : `${boxes} ${packLabel}`
  return `${availableStock} ${unitLabel} in stock (${breakdown})`
}

export type PurchaseCostStats = { avg: number; stddev: number; count: number }

// Population stddev (divide by n, not n-1) — this is a descriptive summary of
// this store's own purchase history, not a sample used to infer a wider
// population, so the small-sample correction doesn't apply.
export function computePurchaseCostStats(
  rows: { medicine_id: number; unit_cost: number }[],
): Map<number, PurchaseCostStats> {
  const costsByMedicine = new Map<number, number[]>()
  for (const row of rows) {
    const list = costsByMedicine.get(row.medicine_id)
    if (list) list.push(row.unit_cost)
    else costsByMedicine.set(row.medicine_id, [row.unit_cost])
  }

  const stats = new Map<number, PurchaseCostStats>()
  for (const [medicineId, costs] of costsByMedicine) {
    const count = costs.length
    const avg = costs.reduce((sum, c) => sum + c, 0) / count
    const variance = costs.reduce((sum, c) => sum + (c - avg) ** 2, 0) / count
    stats.set(medicineId, { avg, stddev: Math.sqrt(variance), count })
  }
  return stats
}

export function numberToWords(num: number): string {
  if (num === 0) return "Zero";
  
  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ", "Ten ", 
    "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen "
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  
  const inWords = (n: number): string => {
    let str = "";
    if (n > 99) {
      str += a[Math.floor(n / 100)] + "Hundred ";
      n = n % 100;
    }
    if (n > 19) {
      str += b[Math.floor(n / 10)] + " ";
      n = n % 10;
    }
    if (n > 0) {
      str += a[n];
    }
    return str;
  };

  let word = "";
  const integerPart = Math.floor(num);
  let temp = integerPart;

  if (temp > 9999999) {
    word += inWords(Math.floor(temp / 10000000)) + "Crore ";
    temp = temp % 10000000;
  }
  if (temp > 99999) {
    word += inWords(Math.floor(temp / 100000)) + "Lakh ";
    temp = temp % 100000;
  }
  if (temp > 999) {
    word += inWords(Math.floor(temp / 1000)) + "Thousand ";
    temp = temp % 1000;
  }
  word += inWords(temp);

  return "Rs. " + word.trim() + " only";
}

/** A submitted form as a plain string record (text fields only). Used to echo values back into a form and for zod parsing; files are never echoed. */
export function formFields(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") out[key] = value;
  return out;
}
