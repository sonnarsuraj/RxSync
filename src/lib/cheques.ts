// Post-dated cheque helpers. Pure (no I/O) so they can be unit tested.

export const CHEQUE_STATUSES = ["pending", "deposited", "cleared", "bounced", "cancelled"] as const;
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];
export const CHEQUE_DIRECTIONS = ["received", "issued"] as const;
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];
export const PARTY_TYPES = ["customer", "supplier", "other"] as const;

export type ChequeLike = {
  direction: string;
  status: string;
  amount: number | string;
  cheque_date: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const todayKey = (now: Date = new Date()) => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Whole days from `from` to `to` (YYYY-MM-DD), positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);
}

/** A cheque is "open" while it can still move money: pending or deposited (bounced ones need follow-up but are listed separately). */
export const isOpen = (status: string) => status === "pending" || status === "deposited";

export type DueBucket = "overdue" | "today" | "thisWeek" | "later" | "closed";

/**
 * overdue = cheque date has passed and it is still pending (not yet deposited); today; thisWeek = within the next 7 days;
 * later; closed = cleared / cancelled / bounced / deposited (already with the bank).
 */
export function dueBucket(c: Pick<ChequeLike, "status" | "cheque_date">, today: string): DueBucket {
  if (c.status !== "pending") return "closed";
  const d = daysBetween(today, c.cheque_date);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d <= 7) return "thisWeek";
  return "later";
}

export type ChequeFilter = { direction?: ChequeDirection | "all"; status?: ChequeStatus | "all"; due?: "all" | "overdue" | "thisWeek" };

/** "thisWeek" chip = today plus the next 7 days (still pending). */
export function filterCheques<T extends ChequeLike>(rows: T[], f: ChequeFilter, today: string): T[] {
  return rows.filter((r) => {
    if (f.direction && f.direction !== "all" && r.direction !== f.direction) return false;
    if (f.status && f.status !== "all" && r.status !== f.status) return false;
    if (f.due === "overdue" && dueBucket(r, today) !== "overdue") return false;
    if (f.due === "thisWeek") {
      const b = dueBucket(r, today);
      if (b !== "today" && b !== "thisWeek") return false;
    }
    return true;
  });
}

export type Totals = { pending: number; deposited: number; cleared: number; bounced: number; open: number; count: number };
const emptyTotals = (): Totals => ({ pending: 0, deposited: 0, cleared: 0, bounced: 0, open: 0, count: 0 });

/** Amount per status per direction (cancelled cheques are ignored). `open` = pending + deposited. */
export function totalsByDirection(rows: ChequeLike[]): Record<ChequeDirection, Totals> {
  const out: Record<ChequeDirection, Totals> = { received: emptyTotals(), issued: emptyTotals() };
  for (const r of rows) {
    if (r.direction !== "received" && r.direction !== "issued") continue;
    if (r.status === "cancelled") continue;
    const t = out[r.direction];
    const a = Number(r.amount);
    t.count += 1;
    if (r.status === "pending") t.pending += a;
    else if (r.status === "deposited") t.deposited += a;
    else if (r.status === "cleared") t.cleared += a;
    else if (r.status === "bounced") t.bounced += a;
  }
  for (const d of CHEQUE_DIRECTIONS) {
    const t = out[d];
    t.open = t.pending + t.deposited;
    for (const k of ["pending", "deposited", "cleared", "bounced", "open"] as const) t[k] = round2(t[k]);
  }
  return out;
}

export function chipCounts(rows: ChequeLike[], today: string): { overdue: number; thisWeek: number } {
  let overdue = 0;
  let thisWeek = 0;
  for (const r of rows) {
    const b = dueBucket(r, today);
    if (b === "overdue") overdue += 1;
    else if (b === "today" || b === "thisWeek") thisWeek += 1;
  }
  return { overdue, thisWeek };
}

/** Allowed status moves (anything can be cancelled while open; a bounced cheque can be re-deposited). */
const NEXT: Record<ChequeStatus, ChequeStatus[]> = {
  pending: ["deposited", "cleared", "bounced", "cancelled"],
  deposited: ["cleared", "bounced", "cancelled"],
  cleared: [],
  bounced: ["pending", "deposited", "cancelled"],
  cancelled: ["pending"],
};
export const nextStatuses = (s: string): ChequeStatus[] => NEXT[s as ChequeStatus] ?? [];
export const canMoveStatus = (from: string, to: string) => nextStatuses(from).includes(to as ChequeStatus);

export type ChequeCsvRow = ChequeLike & { party_name: string; party_type: string; cheque_no: string; bank: string | null; notes: string | null };

export const CHEQUE_CSV_HEADER = ["Direction", "Party", "Party type", "Cheque no", "Bank", "Cheque date", "Amount", "Status", "Notes"];
export function chequeCsvRows(rows: ChequeCsvRow[]): (string | number)[][] {
  return rows.map((r) => [r.direction, r.party_name, r.party_type, r.cheque_no, r.bank ?? "", r.cheque_date, Number(r.amount).toFixed(2), r.status, r.notes ?? ""]);
}
