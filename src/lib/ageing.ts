// Udhaar ageing: how old is the OLDEST part of a customer's balance that is still unpaid?
//
// The ledger (customer_credit_transactions) is a list of signed amounts: positive = the customer owes more (a credit
// sale, an adjustment up, an opening balance), negative = they paid / an advance / an adjustment down. Payments are
// matched against the OLDEST debts first (FIFO), so what is left unpaid is always the newest part; the date of the
// oldest remaining piece is the customer's "ageing". A payment made before any debt (an advance) is held and used up
// by the next debts, so it also reduces what is outstanding.

export type LedgerRow = {
  id?: number;
  amount: number | string;
  created_at: string;
  is_opening?: boolean | null;
};

export type AgeBucket = "b0_30" | "b31_60" | "b61_90" | "b90_plus";

export const AGE_BUCKETS: { key: AgeBucket; min: number; max: number | null }[] = [
  { key: "b0_30", min: 0, max: 30 },
  { key: "b31_60", min: 31, max: 60 },
  { key: "b61_90", min: 61, max: 90 },
  { key: "b90_plus", min: 91, max: null },
];

export type OpenLot = { date: string; amount: number; opening: boolean };

export type Ageing = {
  /** What the ledger says is still owed (sum of the open lots). */
  openAmount: number;
  /** Unused advance (customer paid more than they owed) - 0 when something is still owed. */
  advance: number;
  lots: OpenLot[];
  /** ISO date of the oldest unpaid lot, or null when nothing is owed. */
  oldestDate: string | null;
  /** Whole IST calendar days since the oldest unpaid lot, or null when nothing is owed. */
  days: number | null;
  bucket: AgeBucket | null;
  /** True when the oldest unpaid piece is an imported opening balance (its real age is unknown: it is dated the import day). */
  oldestIsOpening: boolean;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The IST calendar day number (days since 1970-01-01 in IST) of an instant. */
function istDay(iso: string | Date): number {
  const t = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  return Math.floor((t + IST_OFFSET_MS) / DAY_MS);
}

export function bucketForDays(days: number): AgeBucket {
  for (const b of AGE_BUCKETS) if (b.max === null || days <= b.max) return b.key;
  return "b90_plus";
}

export function computeAgeing(rows: LedgerRow[], now: Date = new Date()): Ageing {
  const sorted = [...rows].sort((a, b) => {
    const d = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return d !== 0 ? d : (a.id ?? 0) - (b.id ?? 0);
  });
  const lots: OpenLot[] = [];
  let advance = 0;
  for (const row of sorted) {
    let amt = r2(Number(row.amount));
    if (!Number.isFinite(amt) || amt === 0) continue;
    if (amt > 0) {
      // A new debt first uses up any advance the customer is holding.
      const used = Math.min(advance, amt);
      advance = r2(advance - used);
      amt = r2(amt - used);
      if (amt > 0) lots.push({ date: row.created_at, amount: amt, opening: !!row.is_opening });
    } else {
      // A payment clears the oldest debts first; anything left over becomes an advance.
      let pay = -amt;
      while (pay > 0 && lots.length > 0) {
        const lot = lots[0];
        if (lot.amount <= pay) {
          pay = r2(pay - lot.amount);
          lots.shift();
        } else {
          lot.amount = r2(lot.amount - pay);
          pay = 0;
        }
      }
      if (pay > 0) advance = r2(advance + pay);
    }
  }
  const openAmount = r2(lots.reduce((s, l) => s + l.amount, 0));
  if (lots.length === 0) {
    return { openAmount: 0, advance, lots: [], oldestDate: null, days: null, bucket: null, oldestIsOpening: false };
  }
  const oldest = lots[0];
  const days = Math.max(0, istDay(now) - istDay(oldest.date));
  return {
    openAmount,
    advance: 0,
    lots,
    oldestDate: oldest.date,
    days,
    bucket: bucketForDays(days),
    oldestIsOpening: oldest.opening,
  };
}

export type BucketSummary = Record<AgeBucket, { customers: number; amount: number }> & {
  /** Customers who owe money but have no dated ledger rows to age (e.g. balance set outside the ledger). */
  undated: { customers: number; amount: number };
};

export type AgeingInput = { balance: number; ageing: Ageing | null };

export function summariseBuckets(items: AgeingInput[]): BucketSummary {
  const out: BucketSummary = {
    b0_30: { customers: 0, amount: 0 },
    b31_60: { customers: 0, amount: 0 },
    b61_90: { customers: 0, amount: 0 },
    b90_plus: { customers: 0, amount: 0 },
    undated: { customers: 0, amount: 0 },
  };
  for (const it of items) {
    if (!(it.balance > 0)) continue;
    const slot = it.ageing?.bucket ? out[it.ageing.bucket] : out.undated;
    slot.customers += 1;
    slot.amount = r2(slot.amount + it.balance);
  }
  return out;
}

/**
 * "Top defaulters" ranking weight: how much is owed times how long the oldest part has been unpaid, so a large old
 * debt outranks a small old one and a large fresh one. Undated balances rank last.
 */
export function defaulterScore(balance: number, days: number | null): number {
  if (days === null || !(balance > 0)) return 0;
  return balance * (days + 1);
}
