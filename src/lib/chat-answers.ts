// Pure helpers behind the offline assistant's richer answers: IST date ranges for "this week / this month",
// spelling-tolerant name matching, markdown formatting of the lookups, and the follow-up buttons shown under
// an answer. No server or browser imports, so `npm run test:chat-offline` covers it.

import { formatCurrency } from "@/lib/utils";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- periods

export type SalesPeriod = "yesterday" | "week" | "month" | "last7";

export const SALES_PERIOD_LABEL: Record<SalesPeriod, string> = {
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  last7: "Last 7 days",
};

export type PeriodRange = { from: Date; to: Date; prevFrom: Date; prevTo: Date; label: string; prevLabel: string };

/** UTC instant of 00:00 IST on the given IST calendar date (month may overflow, Date.UTC normalises it). */
function istMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

/**
 * The [from, to) window for a period and the comparable earlier window, all on India days.
 * "This week/month" compare with the same stretch of time in the previous week/month (so far vs so far),
 * never a whole earlier period against a partial current one.
 */
export function salesPeriodRange(period: SalesPeriod, now = new Date()): PeriodRange {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();
  const today = istMidnight(y, m, d);

  switch (period) {
    case "yesterday": {
      const from = new Date(today.getTime() - DAY_MS);
      return { from, to: today, prevFrom: new Date(from.getTime() - DAY_MS), prevTo: from, label: "Yesterday", prevLabel: "the day before" };
    }
    case "last7": {
      const from = new Date(today.getTime() - 6 * DAY_MS);
      // Today is still running, so compare with the same stretch one week earlier, not 7 complete days.
      return {
        from,
        to: now,
        prevFrom: new Date(from.getTime() - 7 * DAY_MS),
        prevTo: new Date(now.getTime() - 7 * DAY_MS),
        label: "Last 7 days",
        prevLabel: "the same days a week earlier",
      };
    }
    case "week": {
      const daysSinceMonday = (ist.getUTCDay() + 6) % 7;
      const from = new Date(today.getTime() - daysSinceMonday * DAY_MS);
      const prevFrom = new Date(from.getTime() - 7 * DAY_MS);
      return { from, to: now, prevFrom, prevTo: new Date(now.getTime() - 7 * DAY_MS), label: "This week", prevLabel: "last week to this time" };
    }
    case "month": {
      const from = istMidnight(y, m, 1);
      const prevFrom = istMidnight(y, m - 1, 1);
      // Same elapsed time into last month, but never past its end (31 March vs February).
      const prevTo = new Date(Math.min(prevFrom.getTime() + (now.getTime() - from.getTime()), from.getTime()));
      return { from, to: now, prevFrom, prevTo, label: "This month", prevLabel: "last month to this date" };
    }
  }
}

// ---------------------------------------------------------------- spelling tolerance

function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** pg_trgm-style similarity of two single words, 0..1. */
export function wordSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let shared = 0;
  for (const g of ta) if (tb.has(g)) shared++;
  return shared / (ta.size + tb.size - shared);
}

const tokens = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** How well a typed query matches a stored name: each query word against its best word in the name, averaged. */
export function nameSimilarity(query: string, name: string): number {
  const q = tokens(query);
  const n = tokens(name);
  if (!q.length || !n.length) return 0;
  let sum = 0;
  for (const qw of q) {
    let best = 0;
    for (const nw of n) best = Math.max(best, wordSimilarity(qw, nw), nw.startsWith(qw) && qw.length >= 3 ? 0.9 : 0);
    sum += best;
  }
  return sum / q.length;
}

export const FUZZY_THRESHOLD = 0.4;

/** The closest names to a misspelt query (best first), or none when nothing is close enough. */
export function closestMatches<T extends { name: string }>(query: string, rows: T[], limit = 3): T[] {
  return rows
    .map((row) => ({ row, score: nameSimilarity(query, row.name) }))
    .filter((r) => r.score >= FUZZY_THRESHOLD)
    .sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name))
    .slice(0, limit)
    .map((r) => r.row);
}

// ---------------------------------------------------------------- formatting

/** Store data dropped into a markdown table cell / bold text must not break the markup. */
export function cell(text: string | null | undefined): string {
  return String(text ?? "").replace(/[|*`[\]\n\r]/g, " ").replace(/\s+/g, " ").trim() || "-";
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** "2026-11-24" (a store-day date column) or an ISO timestamp → "24 Nov 2026" on the India calendar. */
export function displayDate(value: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00+05:30`) : new Date(value);
  return Number.isNaN(d.getTime()) ? value : dateFmt.format(d);
}

export function percentChange(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export type PeriodSalesData = { period: SalesPeriod; count: number; total: number; prevCount: number; prevTotal: number };

export function formatPeriodSales(d: PeriodSalesData, range: Pick<PeriodRange, "label" | "prevLabel">): string {
  const change = percentChange(d.total, d.prevTotal);
  const trend =
    change === null
      ? d.prevCount === 0
        ? `No bills in ${range.prevLabel} to compare with.`
        : ""
      : change === 0
        ? `Same as ${range.prevLabel} (${formatCurrency(d.prevTotal)}).`
        : `${change > 0 ? "▲ Up" : "▼ Down"} **${Math.abs(change)}%** vs ${range.prevLabel} (${formatCurrency(d.prevTotal)}, ${d.prevCount} bills).`;
  const avg = d.count > 0 ? ` · average bill ${formatCurrency(Math.round((d.total / d.count) * 100) / 100)}` : "";
  return (
    `**${range.label}: ${formatCurrency(d.total)}** from ${d.count} completed bill${d.count === 1 ? "" : "s"}${avg}.\n\n` +
    (trend ? `${trend}\n\n` : "") +
    "Bill totals before any returns."
  );
}

export type PaymentSplitData = { count: number; cash: number; upi: number; card: number; credit: number };

export function formatPaymentSplit(d: PaymentSplitData): string {
  if (d.count === 0) return "No completed bills yet today.";
  return (
    `**Today's ${d.count} bill${d.count === 1 ? "" : "s"} by payment**\n\n` +
    "| Mode | Amount |\n| --- | --- |\n" +
    `| Cash | ${formatCurrency(d.cash)} |\n` +
    `| UPI | ${formatCurrency(d.upi)} |\n` +
    `| Card | ${formatCurrency(d.card)} |\n` +
    `| Udhaar (not paid) | ${formatCurrency(d.credit)} |\n\n` +
    "A split cash + UPI bill is divided between the two. Udhaar payments received and refunds aren't included: see [Daily collection](/dashboard/daily-collection)."
  );
}

export type BatchRow = { batchNo: string; expiryDate: string; quantity: number; mrp: number | null };
export type MedicineBatchesData = {
  today: string;
  fuzzy: boolean;
  medicines: { id: number; name: string; unitLabel: string; batches: BatchRow[] }[];
};

export function formatMedicineBatches(d: MedicineBatchesData, query: string): string {
  if (!d.medicines.length) {
    return `No medicine matching **"${cell(query)}"**. Check the spelling, or search in [Inventory](/dashboard/inventory).`;
  }
  const head = d.fuzzy ? `No exact match for **"${cell(query)}"**. Closest:\n\n` : "";
  const parts = d.medicines.map((m) => {
    const total = m.batches.reduce((s, b) => s + b.quantity, 0);
    const title = `**${cell(m.name)}** — ${total} ${cell(m.unitLabel)} in stock`;
    if (!m.batches.length) return `${title}\n\nNo batches with stock.`;
    const rows = m.batches
      .map((b) => {
        const expired = b.expiryDate < d.today;
        return `| ${cell(b.batchNo)} | ${displayDate(b.expiryDate)}${expired ? " ⚠️ expired" : ""} | ${b.quantity} | ${b.mrp == null ? "-" : formatCurrency(b.mrp)} |`;
      })
      .join("\n");
    return `${title}\n\n| Batch | Expiry | Qty | MRP |\n| --- | --- | --- | --- |\n${rows}`;
  });
  return head + parts.join("\n\n");
}

export type CustomerBillsData = {
  fuzzy: boolean;
  customers: { id: number; name: string; phone: string | null }[];
  /** Filled only when exactly one customer matched. */
  bills: { id: number; number: string; date: string; total: number; mode: string; status: string }[];
};

export function formatCustomerBills(d: CustomerBillsData, query: string): string {
  if (!d.customers.length) {
    return `No customer matching **"${cell(query)}"**. Check the spelling, or search in [Customers](/dashboard/customers).`;
  }
  if (d.customers.length > 1) {
    return (
      `${d.fuzzy ? `No exact match for **"${cell(query)}"**. ` : ""}${d.customers.length} customers match. Which one?\n\n` +
      d.customers.map((c) => `- [${cell(c.name)}](/dashboard/customers/${c.id})${c.phone ? ` · ${cell(c.phone)}` : ""}`).join("\n")
    );
  }
  const c = d.customers[0];
  const title = `${d.fuzzy ? `Closest match for **"${cell(query)}"**: ` : ""}**${cell(c.name)}** — last ${d.bills.length} bill${d.bills.length === 1 ? "" : "s"}`;
  if (!d.bills.length) return `**${cell(c.name)}** has no bills yet.`;
  const rows = d.bills
    .map(
      (b) =>
        `| [${cell(b.number)}](/dashboard/sales/${b.id}/invoice) | ${displayDate(b.date)} | ${formatCurrency(b.total)} | ${cell(b.mode)}${b.status === "completed" ? "" : ` (${cell(b.status)})`} |`,
    )
    .join("\n");
  return `${title}\n\n| Bill | Date | Total | Paid by |\n| --- | --- | --- | --- |\n${rows}`;
}

// ---------------------------------------------------------------- follow-up buttons

/** A button under an answer: either asks the next question (`say`) or opens a page (`href`). */
export type FollowUp = { label: string; say?: string; href?: string };

export type FollowUpTopic =
  | "greeting"
  | "help"
  | "todaySales"
  | "salesPeriod"
  | "paymentSplit"
  | "lowStock"
  | "expiring"
  | "topSelling"
  | "medicineStock"
  | "medicineBatches"
  | "customerBalance"
  | "customerDues"
  | "customerBills"
  | "supplierPayables"
  | "invoice"
  | "other";

const START: FollowUp[] = [
  { label: "Today's sales", say: "today sales" },
  { label: "Low stock", say: "low stock" },
  { label: "Expiring soon", say: "expiring" },
  { label: "Who owes", say: "/udhaar" },
];

type Named = { id?: number; name?: string };

function namesFrom(list: unknown): Named[] {
  return Array.isArray(list) ? (list as Named[]).filter((x) => x && typeof x.name === "string") : [];
}

/** Which buttons to show under an answer, from what the answer was about and (for lookups) what it found. */
export function followUpsFor(topic: FollowUpTopic, output?: Record<string, unknown>, period?: SalesPeriod): FollowUp[] {
  switch (topic) {
    case "greeting":
    case "help":
      return START;
    case "todaySales":
      return [
        { label: "Yesterday", say: "yesterday sales" },
        { label: "This week", say: "this week sales" },
        { label: "By payment mode", say: "payment split today" },
      ];
    case "salesPeriod": {
      const options: FollowUp[] = [
        { label: "Today", say: "today sales" },
        { label: "Yesterday", say: "yesterday sales" },
        { label: "This week", say: "this week sales" },
        { label: "This month", say: "this month sales" },
      ];
      const current = period ? SALES_PERIOD_LABEL[period] : "";
      return [...options.filter((o) => o.label !== current).slice(0, 3), { label: "Reports", href: "/dashboard/reports" }];
    }
    case "paymentSplit":
      return [
        { label: "Daily collection", href: "/dashboard/daily-collection" },
        { label: "Today's sales", say: "today sales" },
      ];
    case "lowStock":
      return [
        { label: "Open reorder", href: "/dashboard/orders" },
        { label: "Expiring soon", say: "expiring" },
        { label: "Top sellers", say: "top selling" },
      ];
    case "expiring":
      return [
        { label: "Expiry markdown", href: "/dashboard/insights/expiry-markdown" },
        { label: "How to handle expiry", say: "how to handle expiry" },
        { label: "Low stock", say: "low stock" },
      ];
    case "topSelling":
      return [
        { label: "Dead stock", href: "/dashboard/insights/dead-stock" },
        { label: "Low stock", say: "low stock" },
      ];
    case "medicineStock": {
      const meds = namesFrom(output?.medicines).slice(0, 3);
      if (meds.length === 1) {
        const name = meds[0].name!;
        return [
          { label: "Batches & expiry", say: `batches of ${name}` },
          { label: "Open in inventory", href: `/dashboard/inventory?q=${encodeURIComponent(name)}` },
        ];
      }
      return meds.map((m) => ({ label: `Batches: ${m.name}`, say: `batches of ${m.name}` }));
    }
    case "medicineBatches": {
      const meds = namesFrom(output?.medicines);
      return [
        ...(meds.length === 1 ? [{ label: "Open in inventory", href: `/dashboard/inventory?q=${encodeURIComponent(meds[0].name!)}` }] : []),
        { label: "Expiring soon", say: "expiring" },
      ];
    }
    case "customerBalance": {
      const customers = namesFrom(output?.customers).slice(0, 3);
      if (customers.length === 1) {
        const c = customers[0];
        return [
          { label: "Recent bills", say: `bills of ${c.name}` },
          ...(typeof c.id === "number" ? [{ label: "Open customer", href: `/dashboard/customers/${c.id}` }] : []),
        ];
      }
      return customers.map((c) => ({ label: `Bills: ${c.name}`, say: `bills of ${c.name}` }));
    }
    case "customerDues":
      return [
        { label: "Open outstanding", href: "/dashboard/outstanding" },
        { label: "How to collect", say: "how to collect udhaar" },
      ];
    case "customerBills": {
      const customers = namesFrom(output?.customers);
      if (customers.length === 1) {
        const c = customers[0];
        return [
          { label: "Udhaar balance", say: `${c.name} udhaar` },
          ...(typeof c.id === "number" ? [{ label: "Open customer", href: `/dashboard/customers/${c.id}` }] : []),
        ];
      }
      return customers.slice(0, 3).map((c) => ({ label: `Bills: ${c.name}`, say: `bills of ${c.name}` }));
    }
    case "supplierPayables":
      return [{ label: "Open payables", href: "/dashboard/accounts/payables" }];
    case "invoice": {
      const sale = output?.sale as { id?: unknown } | undefined;
      return [
        ...(typeof sale?.id === "number" ? [{ label: "Open invoice", href: `/dashboard/sales/${sale.id}/invoice` }] : []),
        { label: "How to return", say: "how to return a bill" },
      ];
    }
    case "other":
      return [{ label: "What can you do?", say: "help" }];
  }
}
