// Supplier payables: what we owe each supplier, how old the oldest unpaid bill is, and whether it is due.
// Pure. Reuses the FIFO ledger ageing (lib/ageing.ts): supplier_payable_transactions uses the same sign convention
// (positive = we owe more, negative = we paid).
import { computeAgeing, type LedgerRow } from "./ageing";

const round2 = (n: number) => Math.round(n * 100) / 100;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export type PayableGroup = "overdue" | "due7" | "later" | "noTerms";
export const PAYABLE_GROUPS: PayableGroup[] = ["overdue", "due7", "later", "noTerms"];

export type PayableInput = {
  id: number;
  name: string;
  phone: string | null;
  payable_balance: number | string;
  credit_days: number | null;
  /** Date (YYYY-MM-DD) of the supplier's latest purchase bill, if any. */
  lastPurchaseDate: string | null;
  ledger: LedgerRow[];
};

export type PayableRow = {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
  creditDays: number | null;
  lastPurchaseDate: string | null;
  /** ISO date of the oldest unpaid piece of the balance (from the ledger), else the last purchase date. */
  oldestUnpaid: string | null;
  /** Days since the oldest unpaid piece; null when nothing dates it. */
  ageDays: number | null;
  /** Oldest unpaid date + credit days (YYYY-MM-DD), null without credit terms or a date. */
  dueDate: string | null;
  /** Negative = overdue by that many days. */
  daysToDue: number | null;
  group: PayableGroup;
};

const istDayNumber = (d: Date | string) => Math.floor(((typeof d === "string" ? new Date(d) : d).getTime() + IST_OFFSET_MS) / DAY_MS);
const dayNumberToKey = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export function buildPayable(input: PayableInput, now: Date = new Date()): PayableRow | null {
  const balance = round2(Number(input.payable_balance));
  if (!(balance > 0)) return null;
  const ageing = computeAgeing(input.ledger, now);
  const oldest = ageing.oldestDate ?? input.lastPurchaseDate;
  const today = istDayNumber(now);
  const oldestDay = oldest ? (oldest.length === 10 ? Math.floor(new Date(`${oldest}T00:00:00Z`).getTime() / DAY_MS) : istDayNumber(oldest)) : null;
  const ageDays = oldestDay === null ? null : Math.max(0, today - oldestDay);
  const credit = input.credit_days;
  let dueDate: string | null = null;
  let daysToDue: number | null = null;
  let group: PayableGroup = "noTerms";
  if (oldestDay !== null && credit !== null && credit !== undefined) {
    const dueDay = oldestDay + credit;
    dueDate = dayNumberToKey(dueDay);
    daysToDue = dueDay - today;
    group = daysToDue < 0 ? "overdue" : daysToDue <= 7 ? "due7" : "later";
  }
  return {
    id: input.id,
    name: input.name,
    phone: input.phone,
    balance,
    creditDays: credit ?? null,
    lastPurchaseDate: input.lastPurchaseDate,
    oldestUnpaid: oldest,
    ageDays,
    dueDate,
    daysToDue,
    group,
  };
}

export function buildPayables(inputs: PayableInput[], now: Date = new Date()): PayableRow[] {
  const rows = inputs.map((i) => buildPayable(i, now)).filter((r): r is PayableRow => r !== null);
  // Most urgent first: overdue (most overdue first), due soon, later, then no terms; biggest balance breaks ties.
  const rank: Record<PayableGroup, number> = { overdue: 0, due7: 1, later: 2, noTerms: 3 };
  return rows.sort((a, b) => rank[a.group] - rank[b.group] || (a.daysToDue ?? 0) - (b.daysToDue ?? 0) || b.balance - a.balance || a.name.localeCompare(b.name));
}

export function payableTotals(rows: PayableRow[]): { total: number; byGroup: Record<PayableGroup, { count: number; amount: number }> } {
  const byGroup: Record<PayableGroup, { count: number; amount: number }> = {
    overdue: { count: 0, amount: 0 },
    due7: { count: 0, amount: 0 },
    later: { count: 0, amount: 0 },
    noTerms: { count: 0, amount: 0 },
  };
  let total = 0;
  for (const r of rows) {
    byGroup[r.group].count += 1;
    byGroup[r.group].amount = round2(byGroup[r.group].amount + r.balance);
    total += r.balance;
  }
  return { total: round2(total), byGroup };
}

export const PAYABLES_CSV_HEADER = ["Supplier", "Phone", "Payable", "Last purchase", "Oldest unpaid", "Age (days)", "Credit days", "Due date", "Status"];
export function payablesCsvRows(rows: PayableRow[]): (string | number)[][] {
  return rows.map((r) => [
    r.name,
    r.phone ?? "",
    r.balance.toFixed(2),
    r.lastPurchaseDate ?? "",
    // Timestamps are UTC: take the India calendar day (an IST midnight is the previous UTC day).
    r.oldestUnpaid ? new Date(new Date(r.oldestUnpaid).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : "",
    r.ageDays ?? "",
    r.creditDays ?? "",
    r.dueDate ?? "",
    r.group === "overdue" ? "overdue" : r.group === "due7" ? "due in 7 days" : r.group === "later" ? "later" : "no credit terms",
  ]);
}

/** Parses the inline editor's value: blank = clear, whole number 0..365 = days, anything else = invalid. */
export function parseCreditDays(v: string): { ok: true; value: number | null } | { ok: false } {
  const s = v.trim();
  if (s === "") return { ok: true, value: null };
  if (!/^\d{1,3}$/.test(s)) return { ok: false };
  const n = Number(s);
  return n >= 0 && n <= 365 ? { ok: true, value: n } : { ok: false };
}
