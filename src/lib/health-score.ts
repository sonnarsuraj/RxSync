// Store health score, 0-100. Pure.
//
// Weights (points out of 100; a part with no data is left out and the rest are re-scaled to 100):
//   availability  30  share of active medicines with stock above their reorder level
//   expiry        25  share of stock value expiring within 60 days (or already expired)
//   udhaar        20  share of outstanding udhaar older than 60 days (needs ageing), else outstanding balance vs 30-day sales
//   trend         15  last 30 days of sales vs the 30 days before
//   compliance    10  licences on file: valid = 1, expiring soon = 0.5, expired = 0
//
// Part scores are 0-100 (100 = healthy):
//   availability = 100 - 200 * lowShare            (50% of medicines low = 0)
//   expiry       = 100 - 400 * exposedShare        (25% of value at risk = 0)
//   udhaar       = 100 - 100 * olderThan60Share    | fallback: 100 - 100 * (balance / sales30) / 1.5
//   trend        = 70 + change%                    (flat = 70, +30% = 100, -70% = 0)
//   compliance   = 100 * average licence points
// Grade: A >= 85, B >= 70, C >= 55, D >= 40, else E.

export type PartKey = "availability" | "expiry" | "udhaar" | "trend" | "compliance";

export const HEALTH_WEIGHTS: Record<PartKey, number> = { availability: 30, expiry: 25, udhaar: 20, trend: 15, compliance: 10 };

export type HealthInput = {
  /** Active medicines in the catalogue. */
  activeMedicines: number;
  /** Of those, how many are at or below their reorder level (out of stock included). */
  lowStockMedicines: number;
  /** Total value of stock on hand and the part of it expiring within 60 days (or expired). */
  stockValue: number;
  expiringValue60: number;
  /** Outstanding udhaar: total, and (when ageing is available) the part older than 60 days. */
  udhaarBalance: number;
  udhaarOlder60?: number | null;
  /** Sales over the last 30 days and the 30 days before. */
  sales30: number;
  salesPrev30: number;
  /** Licences on file: how many valid / expiring soon / expired. Null when the table or data is missing. */
  licences?: { valid: number; expiring: number; expired: number } | null;
};

export type HealthPart = {
  key: PartKey;
  /** English label/hint; the UI should translate by key + hintKey. */
  label: string;
  score: number;
  weight: number;
  hint: string;
  hintKey: string;
  hintParams: Record<string, number>;
};

export type HealthResult = {
  score: number;
  grade: "A" | "B" | "C" | "D" | "E";
  parts: HealthPart[];
};

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const pct = (n: number) => Math.round(n * 100);

export function gradeFor(score: number): HealthResult["grade"] {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "E";
}

export function computeHealth(input: HealthInput): HealthResult {
  const parts: HealthPart[] = [];

  if (input.activeMedicines > 0) {
    const lowShare = clamp(input.lowStockMedicines / input.activeMedicines, 0, 1);
    const score = clamp(Math.round(100 - 200 * lowShare));
    parts.push({
      key: "availability",
      label: "Stock availability",
      score,
      weight: HEALTH_WEIGHTS.availability,
      hint: score >= 85 ? "Most medicines are well stocked." : `${input.lowStockMedicines} medicines are at or below their reorder level. Reorder them.`,
      hintKey: score >= 85 ? "availabilityGood" : "availabilityLow",
      hintParams: { count: input.lowStockMedicines },
    });
  }

  if (input.stockValue > 0) {
    const share = clamp(input.expiringValue60 / input.stockValue, 0, 1);
    const score = clamp(Math.round(100 - 400 * share));
    parts.push({
      key: "expiry",
      label: "Expiry exposure",
      score,
      weight: HEALTH_WEIGHTS.expiry,
      hint: score >= 85 ? "Very little stock is close to expiry." : `${pct(share)}% of stock value expires within 60 days. Return or discount it.`,
      hintKey: score >= 85 ? "expiryGood" : "expiryHigh",
      hintParams: { percent: pct(share) },
    });
  }

  if (input.udhaarBalance <= 0) {
    parts.push({
      key: "udhaar",
      label: "Udhaar health",
      score: 100,
      weight: HEALTH_WEIGHTS.udhaar,
      hint: "No udhaar outstanding.",
      hintKey: "udhaarNone",
      hintParams: {},
    });
  } else if (input.udhaarOlder60 != null) {
    const share = clamp(input.udhaarOlder60 / input.udhaarBalance, 0, 1);
    const score = clamp(Math.round(100 - 100 * share));
    parts.push({
      key: "udhaar",
      label: "Udhaar health",
      score,
      weight: HEALTH_WEIGHTS.udhaar,
      hint: score >= 85 ? "Udhaar is mostly recent." : `${pct(share)}% of udhaar is older than 60 days. Follow up.`,
      hintKey: score >= 85 ? "udhaarGood" : "udhaarOld",
      hintParams: { percent: pct(share) },
    });
  } else {
    const ratio = input.sales30 > 0 ? input.udhaarBalance / input.sales30 : 1.5;
    const score = clamp(Math.round(100 - (ratio / 1.5) * 100));
    parts.push({
      key: "udhaar",
      label: "Udhaar health",
      score,
      weight: HEALTH_WEIGHTS.udhaar,
      hint: score >= 85 ? "Outstanding udhaar is small next to your sales." : `Outstanding udhaar is ${pct(ratio)}% of the last 30 days' sales. Collect it.`,
      hintKey: score >= 85 ? "udhaarGood" : "udhaarHigh",
      hintParams: { percent: pct(ratio) },
    });
  }

  if (input.sales30 > 0 || input.salesPrev30 > 0) {
    let score: number;
    let change = 0;
    if (input.salesPrev30 > 0) {
      change = ((input.sales30 - input.salesPrev30) / input.salesPrev30) * 100;
      score = clamp(Math.round(70 + change));
    } else {
      score = 80; // nothing before to compare with (new store): neutral-good
    }
    const rounded = Math.round(change);
    parts.push({
      key: "trend",
      label: "Sales trend",
      score,
      weight: HEALTH_WEIGHTS.trend,
      hint: score >= 70 ? "Sales are holding steady or growing." : `Sales are down ${Math.abs(rounded)}% on the previous 30 days.`,
      hintKey: score >= 70 ? "trendGood" : "trendDown",
      hintParams: { percent: Math.abs(rounded) },
    });
  }

  const lic = input.licences;
  const licTotal = lic ? lic.valid + lic.expiring + lic.expired : 0;
  if (lic && licTotal > 0) {
    const score = clamp(Math.round(((lic.valid + lic.expiring * 0.5) / licTotal) * 100));
    parts.push({
      key: "compliance",
      label: "Licences",
      score,
      weight: HEALTH_WEIGHTS.compliance,
      hint: score >= 85 ? "All licences are valid." : `${lic.expired} expired and ${lic.expiring} expiring soon. Renew them.`,
      hintKey: score >= 85 ? "complianceGood" : "complianceDue",
      hintParams: { expired: lic.expired, expiring: lic.expiring },
    });
  }

  const totalWeight = parts.reduce((s, p) => s + p.weight, 0);
  const score = totalWeight > 0 ? clamp(Math.round(parts.reduce((s, p) => s + p.score * p.weight, 0) / totalWeight)) : 0;
  return { score, grade: gradeFor(score), parts };
}

/** The `n` lowest-scoring parts (ties keep their order). */
export function weakestParts(result: HealthResult, n = 3): HealthPart[] {
  return result.parts
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.score - b.p.score || a.i - b.i)
    .slice(0, n)
    .map((x) => x.p);
}
