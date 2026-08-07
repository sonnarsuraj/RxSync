import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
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

// Matches Postgres's `round(numeric, 2)` (round-half-away-from-zero) — used
// wherever a client-side preview needs to reproduce a server RPC's exact
// rounding order (e.g. rounding CGST/SGST separately before deriving
// subtotal by subtraction, the same way create_sale does) rather than just
// rounding the final displayed number, which can land on a different paisa.
export function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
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
