// "Today at a glance": pure builder + plain-text formatter (for the WhatsApp share / copy buttons).
import { summarizeCounter, percentChange, type CounterSale, type CounterSummary } from "./dashboard-counter";
import type { Anomaly } from "./anomalies";

export type TopMedicine = { name: string; quantity: number };

export type DigestDeltas = {
  /** Percent change vs the same weekday last week; null when last week had nothing to compare with. */
  sales: number | null;
  bills: number | null;
  averageBill: number | null;
};

export type Digest = {
  /** IST day, "YYYY-MM-DD". */
  date: string;
  today: CounterSummary;
  lastWeek: CounterSummary;
  deltas: DigestDeltas;
  udhaarCollected: number;
  topMedicines: TopMedicine[];
  lowStockCount: number;
  expiring30Count: number;
  anomalies: Anomaly[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Adds up quantity per medicine name and returns the best `limit`, ties broken by name. */
export function topMedicinesByQuantity(items: { name: string; quantity: number | string }[], limit = 5): TopMedicine[] {
  const byName = new Map<string, number>();
  for (const it of items) {
    const q = Number(it.quantity);
    if (!it.name || !Number.isFinite(q) || q <= 0) continue;
    byName.set(it.name, (byName.get(it.name) ?? 0) + q);
  }
  return [...byName.entries()]
    .map(([name, quantity]) => ({ name, quantity }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** The IST day exactly 7 days before an IST day key. */
export function sameWeekdayLastWeek(dayKey: string): string {
  const t = Date.parse(`${dayKey}T00:00:00Z`) - 7 * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function buildDigest(input: {
  date: string;
  todaySales: CounterSale[];
  lastWeekSales: CounterSale[];
  udhaarCollected: number;
  topItems: { name: string; quantity: number | string }[];
  lowStockCount: number;
  expiring30Count: number;
  anomalies: Anomaly[];
}): Digest {
  const today = summarizeCounter(input.todaySales);
  const lastWeek = summarizeCounter(input.lastWeekSales);
  return {
    date: input.date,
    today,
    lastWeek,
    deltas: {
      sales: percentChange(today.totalSales, lastWeek.totalSales),
      bills: percentChange(today.billCount, lastWeek.billCount),
      averageBill: percentChange(today.averageBill, lastWeek.averageBill),
    },
    udhaarCollected: r2(Math.abs(input.udhaarCollected)),
    topMedicines: topMedicinesByQuantity(input.topItems, 5),
    lowStockCount: Math.max(0, input.lowStockCount),
    expiring30Count: Math.max(0, input.expiring30Count),
    anomalies: input.anomalies,
  };
}

export function formatDelta(pct: number | null): string {
  if (pct === null) return "";
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export type DigestLabels = {
  title: string;
  sales: string;
  bills: string;
  avgBill: string;
  cash: string;
  upi: string;
  card: string;
  udhaar: string;
  udhaarCollected: string;
  vsLastWeek: string;
  topMedicines: string;
  lowStock: string;
  expiring: string;
  needsReview: string;
  anomaly: (a: Anomaly) => string;
  footer?: string;
};

/** WhatsApp-friendly plain text (asterisks make bold in WhatsApp). `money` formats rupees, e.g. formatCurrency. */
export function formatDigestText(digest: Digest, storeName: string, labels: DigestLabels, money: (n: number) => string, dateLabel?: string): string {
  const t = digest.today;
  const d = digest.deltas;
  const delta = (pct: number | null) => (pct === null ? "" : ` (${formatDelta(pct)} ${labels.vsLastWeek})`);
  const lines: string[] = [];
  lines.push(`*${storeName}* - ${labels.title} (${dateLabel ?? digest.date})`);
  lines.push("");
  lines.push(`${labels.sales}: ${money(t.totalSales)}${delta(d.sales)}`);
  lines.push(`${labels.bills}: ${t.billCount}${delta(d.bills)}`);
  lines.push(`${labels.avgBill}: ${money(t.averageBill)}${delta(d.averageBill)}`);
  lines.push(`${labels.cash}: ${money(t.cash)} | ${labels.upi}: ${money(t.upi)} | ${labels.card}: ${money(t.card)} | ${labels.udhaar}: ${money(t.onCredit)}`);
  lines.push(`${labels.udhaarCollected}: ${money(digest.udhaarCollected)}`);
  if (digest.topMedicines.length > 0) {
    lines.push("");
    lines.push(`*${labels.topMedicines}*`);
    digest.topMedicines.forEach((m, i) => lines.push(`${i + 1}. ${m.name} x ${m.quantity}`));
  }
  lines.push("");
  lines.push(`${labels.lowStock}: ${digest.lowStockCount}`);
  lines.push(`${labels.expiring}: ${digest.expiring30Count}`);
  if (digest.anomalies.length > 0) {
    lines.push("");
    lines.push(`*${labels.needsReview}*`);
    for (const a of digest.anomalies.slice(0, 10)) lines.push(`- ${labels.anomaly(a)}`);
  }
  if (labels.footer) {
    lines.push("");
    lines.push(labels.footer);
  }
  return lines.join("\n");
}

/** wa.me link with the text pre-filled and no recipient (the owner picks the chat). */
export function digestWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
