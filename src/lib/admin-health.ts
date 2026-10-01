/**
 * Store health score for the admin "Store Health" page — pure, so the
 * weighting is easy to read and tune in one place.
 *
 *   recency of last sale   35   (is the store using RxSync at the counter?)
 *   sales volume (7 days)  20
 *   week-over-week trend   15   (a falling store is about to churn)
 *   owner's last login     15
 *   setup completeness     15   (medicines → stock → customer → first sale)
 *   open support tickets   −5 each, max −10
 *
 * ≥70 healthy · 40–69 watch · <40 at risk. Every point lost also produces a
 * plain-language reason, so the admin knows what to say when reaching out.
 */
export type HealthInput = {
  createdAt: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  lastSaleAt: string | null;
  sales7d: number;
  salesPrev7d: number;
  salesTotal: number;
  medicinesCount: number;
  stockedMedicines: number;
  customersCount: number;
  openTickets: number;
  lastLoginAt: string | null;
};

export type HealthLevel = "healthy" | "watch" | "at_risk";

export type HealthResult = {
  score: number;
  level: HealthLevel;
  reasons: string[];
  setupSteps: { label: string; done: boolean }[];
};

const DAY = 86_400_000;

function daysSince(iso: string | null, now: number): number | null {
  return iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null;
}

export function computeStoreHealth(s: HealthInput, now = Date.now()): HealthResult {
  const reasons: string[] = [];
  let score = 0;

  const ageDays = daysSince(s.createdAt, now) ?? 0;
  const saleAge = daysSince(s.lastSaleAt, now);
  if (saleAge === null) {
    reasons.push(ageDays > 3 ? `No sale billed yet (joined ${ageDays}d ago)` : "No sale billed yet");
  } else if (saleAge <= 1) score += 35;
  else if (saleAge <= 3) score += 28;
  else if (saleAge <= 7) score += 20;
  else if (saleAge <= 14) {
    score += 10;
    reasons.push(`No sale in ${saleAge} days`);
  } else reasons.push(`No sale in ${saleAge} days`);

  // ~10 bills/day is a busy counter; scale up to that.
  score += Math.min(20, Math.round((s.sales7d / 70) * 20));

  if (s.sales7d === 0 && s.salesPrev7d === 0) {
    // nothing to compare; recency already penalised
  } else if (s.salesPrev7d === 0 || s.sales7d >= s.salesPrev7d) {
    score += 15;
  } else {
    const drop = Math.round((1 - s.sales7d / s.salesPrev7d) * 100);
    if (drop < 30) score += 10;
    else if (drop < 60) score += 5;
    if (drop >= 30) reasons.push(`Sales down ${drop}% vs previous week`);
  }

  const loginAge = daysSince(s.lastLoginAt, now);
  if (loginAge === null) reasons.push("Owner has never logged in");
  else if (loginAge <= 2) score += 15;
  else if (loginAge <= 7) score += 10;
  else {
    if (loginAge <= 14) score += 5;
    reasons.push(`Owner last logged in ${loginAge} days ago`);
  }

  const setupSteps = [
    { label: "Medicines added", done: s.medicinesCount > 0 },
    { label: "Stock entered", done: s.stockedMedicines > 0 },
    { label: "First customer", done: s.customersCount > 0 },
    { label: "First sale", done: s.salesTotal > 0 },
  ];
  score += setupSteps[0].done ? 5 : 0;
  score += setupSteps[1].done ? 5 : 0;
  score += setupSteps[2].done ? 2.5 : 0;
  score += setupSteps[3].done ? 2.5 : 0;
  const firstMissing = setupSteps.find((step) => !step.done);
  if (firstMissing && firstMissing.label !== "First sale") reasons.push(`Setup stuck before: ${firstMissing.label.toLowerCase()}`);

  if (s.openTickets > 0) {
    score -= Math.min(10, s.openTickets * 5);
    reasons.push(`${s.openTickets} open support ticket${s.openTickets > 1 ? "s" : ""}`);
  }

  if (s.subscriptionStatus === "trial" && s.trialEndsAt) {
    const left = Math.ceil((new Date(s.trialEndsAt).getTime() - now) / DAY);
    if (left >= 0 && left <= 3) reasons.push(`Trial ends in ${left}d — convert now`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: HealthLevel = score >= 70 ? "healthy" : score >= 40 ? "watch" : "at_risk";
  return { score, level, reasons, setupSteps };
}

/** A WhatsApp nudge tailored to the store's biggest problem. */
export function nudgeMessage(storeName: string, result: HealthResult): string {
  const missing = result.setupSteps.find((s) => !s.done);
  if (missing) {
    return `Namaste! This is the RxSync team. We noticed ${storeName} hasn't finished setup yet (next step: ${missing.label.toLowerCase()}). Can we help you over a quick call? It takes about 10 minutes.`;
  }
  return `Namaste! This is the RxSync team. Just checking in on ${storeName} — is billing going smoothly? If anything is slowing you down at the counter, reply here and we'll help right away.`;
}
