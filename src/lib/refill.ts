// Refill reminders: finds customers who buy the same medicine on a regular cycle and are now due again.
// Pure functions (no I/O) so the rules are easy to read and test. The page feeds them completed sales lines.

export type SaleLine = {
  customerId: number;
  customerName: string;
  phone: string | null;
  medicineId: number;
  medicineName: string;
  /** ISO timestamp of the bill. */
  saleDate: string;
};

export type RefillBucket = "dueNow" | "upcoming" | "lapsed";

export type RefillMedicine = {
  medicineId: number;
  medicineName: string;
  /** YYYY-MM-DD of the last purchase. */
  lastBought: string;
  /** YYYY-MM-DD the next purchase is expected. */
  dueDate: string;
  /** Typical days between purchases (median). */
  cycleDays: number;
  /** Positive = days overdue, negative = days still to go. */
  daysOverdue: number;
  bucket: RefillBucket;
  purchases: number;
};

export type RefillCustomer = {
  customerId: number;
  name: string;
  phone: string | null;
  medicines: RefillMedicine[];
  /** The most urgent bucket among this customer's medicines. */
  bucket: RefillBucket;
  /** Largest daysOverdue, used to sort (most overdue first). */
  maxOverdue: number;
};

// A cycle shorter than this is the same course bought twice in a row (two bills in a fortnight), not a refill.
const MIN_CYCLE_DAYS = 14;
// Longer than this and it's seasonal or occasional, not something to nudge about.
const MAX_CYCLE_DAYS = 100;
// Remind a little before it runs out, not on the day.
const UPCOMING_WINDOW_DAYS = 3;
// Up to this many days late it's a normal "due now"; beyond it the customer has probably moved on.
const LAPSED_AFTER_DAYS = 21;
// After this many days overdue stop listing it at all.
const DROP_AFTER_DAYS = 90;

const DAY_MS = 86_400_000;

const IST_OFFSET_MS = 330 * 60_000;

/** Calendar day in India (YYYY-MM-DD), so a bill at 11:50 pm IST and one at 12:10 am are different days and the
 * server's own timezone (UTC on Vercel) never shifts a bill to the wrong day. */
export function dayKey(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** ISO timestamp N days before now (kept here so server components don't call Date.now() during render). */
export function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

export function todayKeyIST(): string {
  return dayKey(new Date());
}

function dayNumber(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function addDays(key: string, days: number): string {
  const d = new Date((dayNumber(key) + days) * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const BUCKET_RANK: Record<RefillBucket, number> = { dueNow: 0, upcoming: 1, lapsed: 2 };

export function buildRefillList(lines: SaleLine[], todayKey: string): RefillCustomer[] {
  // customer -> medicine -> set of purchase days
  const byCustomer = new Map<number, { name: string; phone: string | null; meds: Map<number, { name: string; days: Set<string> }> }>();
  for (const line of lines) {
    let customer = byCustomer.get(line.customerId);
    if (!customer) {
      customer = { name: line.customerName, phone: line.phone, meds: new Map() };
      byCustomer.set(line.customerId, customer);
    }
    let med = customer.meds.get(line.medicineId);
    if (!med) {
      med = { name: line.medicineName, days: new Set() };
      customer.meds.set(line.medicineId, med);
    }
    med.days.add(dayKey(line.saleDate));
  }

  const today = dayNumber(todayKey);
  const result: RefillCustomer[] = [];

  for (const [customerId, customer] of byCustomer) {
    const medicines: RefillMedicine[] = [];
    for (const [medicineId, med] of customer.meds) {
      const days = [...med.days].sort();
      if (days.length < 2) continue; // one purchase is no cycle
      const gaps: number[] = [];
      for (let i = 1; i < days.length; i++) gaps.push(dayNumber(days[i]) - dayNumber(days[i - 1]));
      // Ignore back-to-back bills of the same course when working out the rhythm.
      const usable = gaps.filter((g) => g >= MIN_CYCLE_DAYS);
      if (usable.length === 0) continue;
      const cycle = median(usable);
      if (cycle < MIN_CYCLE_DAYS || cycle > MAX_CYCLE_DAYS) continue;

      const lastBought = days[days.length - 1];
      const dueDate = addDays(lastBought, cycle);
      const daysOverdue = today - dayNumber(dueDate);

      let bucket: RefillBucket;
      if (daysOverdue < -UPCOMING_WINDOW_DAYS) continue; // not time yet
      else if (daysOverdue < 0) bucket = "upcoming";
      else if (daysOverdue <= LAPSED_AFTER_DAYS) bucket = "dueNow";
      else if (daysOverdue <= DROP_AFTER_DAYS) bucket = "lapsed";
      else continue;

      medicines.push({
        medicineId,
        medicineName: med.name,
        lastBought,
        dueDate,
        cycleDays: cycle,
        daysOverdue,
        bucket,
        purchases: days.length,
      });
    }
    if (medicines.length === 0) continue;
    medicines.sort((a, b) => BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket] || b.daysOverdue - a.daysOverdue);
    result.push({
      customerId,
      name: customer.name,
      phone: customer.phone,
      medicines,
      bucket: medicines[0].bucket,
      maxOverdue: Math.max(...medicines.map((m) => m.daysOverdue)),
    });
  }

  return result.sort((a, b) => BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket] || b.maxOverdue - a.maxOverdue);
}
