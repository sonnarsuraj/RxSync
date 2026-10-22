// Smart reorder + purchase-order maths. Pure functions (no I/O) so the rules are easy to read and test.
// Quantities are in base units (tablets, ml...) like the rest of the app's stock.

export const DEFAULT_LEAD_DAYS = 7;
export const DEFAULT_SAFETY_DAYS = 3;
const DAY_MS = 86_400_000;

export type SaleQtyLine = { medicineId: number; quantity: number; saleDate: string };

export type ReorderMedicine = {
  id: number;
  name: string;
  unitLabel: string;
  onHand: number;
  sellingPrice: number;
  /** Supplier of the most recent purchase, if any. */
  lastSupplierId: number | null;
  /** Rate (unit cost) of the most recent purchase, if any. */
  lastRate: number | null;
};

export type OpenShortbook = { id: number; medicineId: number | null; itemName: string; quantity: number };

export type ReorderRow = {
  /** "m:<medicineId>" for catalog medicines, "s:<shortbookId>" for free-text shortbook items. */
  key: string;
  medicineId: number | null;
  name: string;
  unitLabel: string;
  onHand: number;
  avg30: number;
  avg60: number;
  velocity: number;
  /** null when the item has no sales history. */
  daysLeft: number | null;
  shortbookQty: number;
  suggestedQty: number;
  supplierId: number | null;
  rate: number | null;
};

export type ReorderGroup = { supplierId: number | null; rows: ReorderRow[] };

/** Units sold per day: the 30-day average, falling back to the 60-day one when nothing sold in the last 30 days. */
export function pickVelocity(avg30: number, avg60: number): number {
  return avg30 > 0 ? avg30 : avg60;
}

export function suggestedOrderQty(velocity: number, onHand: number, leadDays: number, safetyDays: number, shortbookQty = 0): number {
  const need = Math.ceil(velocity * (leadDays + safetyDays) - onHand - 1e-9);
  return Math.max(0, need) + Math.max(0, Math.ceil(shortbookQty - 1e-9));
}

export function daysOfStockLeft(onHand: number, velocity: number): number | null {
  if (!(velocity > 0)) return null;
  return Math.round((onHand / velocity) * 10) / 10;
}

export type SoldTotals = { medicineId: number; sold30: number; sold60: number };

/** Collapse completed-sale lines into per-medicine totals for the last 30 and 60 days (compact enough to send to the browser). */
export function aggregateSales(sales: SaleQtyLine[], now: Date = new Date()): SoldTotals[] {
  const t30 = now.getTime() - 30 * DAY_MS;
  const t60 = now.getTime() - 60 * DAY_MS;
  const totals = new Map<number, SoldTotals>();
  for (const line of sales) {
    const ts = Date.parse(line.saleDate);
    if (!Number.isFinite(ts) || ts < t60 || ts > now.getTime()) continue;
    const t = totals.get(line.medicineId) ?? { medicineId: line.medicineId, sold30: 0, sold60: 0 };
    t.sold60 += line.quantity;
    if (ts >= t30) t.sold30 += line.quantity;
    totals.set(line.medicineId, t);
  }
  return [...totals.values()];
}

export function buildReorderRows(
  medicines: ReorderMedicine[],
  sold: SoldTotals[],
  shortbook: OpenShortbook[],
  leadDays: number,
  safetyDays: number,
): ReorderRow[] {
  const sold30 = new Map<number, number>(sold.map((s) => [s.medicineId, s.sold30]));
  const sold60 = new Map<number, number>(sold.map((s) => [s.medicineId, s.sold60]));
  const sbByMedicine = new Map<number, number>();
  for (const e of shortbook) {
    if (e.medicineId != null) sbByMedicine.set(e.medicineId, (sbByMedicine.get(e.medicineId) ?? 0) + e.quantity);
  }

  const rows: ReorderRow[] = [];
  for (const m of medicines) {
    const avg30 = (sold30.get(m.id) ?? 0) / 30;
    const avg60 = (sold60.get(m.id) ?? 0) / 60;
    const velocity = pickVelocity(avg30, avg60);
    const shortbookQty = sbByMedicine.get(m.id) ?? 0;
    rows.push({
      key: `m:${m.id}`,
      medicineId: m.id,
      name: m.name,
      unitLabel: m.unitLabel,
      onHand: m.onHand,
      avg30,
      avg60,
      velocity,
      daysLeft: daysOfStockLeft(m.onHand, velocity),
      shortbookQty,
      suggestedQty: suggestedOrderQty(velocity, m.onHand, leadDays, safetyDays, shortbookQty),
      supplierId: m.lastSupplierId,
      rate: m.lastRate,
    });
  }
  for (const e of shortbook) {
    if (e.medicineId != null) continue;
    rows.push({
      key: `s:${e.id}`,
      medicineId: null,
      name: e.itemName,
      unitLabel: "",
      onHand: 0,
      avg30: 0,
      avg60: 0,
      velocity: 0,
      daysLeft: null,
      shortbookQty: e.quantity,
      suggestedQty: Math.max(1, Math.ceil(e.quantity - 1e-9)),
      supplierId: null,
      rate: null,
    });
  }
  return rows;
}

/** Items that need ordering first (lowest days-of-stock first), grouped by supplier; the "Unassigned" group goes last. */
export function groupBySupplier(rows: ReorderRow[], onlyNeeded: boolean, supplierName: (id: number) => string): ReorderGroup[] {
  const map = new Map<number | null, ReorderRow[]>();
  for (const r of rows) {
    if (onlyNeeded && r.suggestedQty <= 0) continue;
    const list = map.get(r.supplierId) ?? [];
    list.push(r);
    map.set(r.supplierId, list);
  }
  const urgency = (r: ReorderRow) => (r.daysLeft == null ? (r.suggestedQty > 0 ? 0.5 : 9999) : r.daysLeft);
  const groups: ReorderGroup[] = [...map.entries()].map(([supplierId, list]) => ({
    supplierId,
    rows: list.sort((a, b) => urgency(a) - urgency(b) || a.name.localeCompare(b.name)),
  }));
  return groups.sort((a, b) => {
    if (a.supplierId == null) return 1;
    if (b.supplierId == null) return -1;
    return supplierName(a.supplierId).localeCompare(supplierName(b.supplierId));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Purchase orders

export type PoStatus = "draft" | "sent" | "partial" | "received" | "cancelled";

export const PO_NEXT_STATUS: Record<PoStatus, PoStatus[]> = {
  draft: ["sent", "cancelled"],
  sent: ["partial", "received", "cancelled"],
  partial: ["received", "cancelled"],
  received: [],
  cancelled: [],
};

export function canTransition(from: PoStatus, to: PoStatus): boolean {
  return PO_NEXT_STATUS[from].includes(to);
}

export type PoLine = { itemName: string; orderedQty: number; receivedQty: number; rate: number | null };

export function formatPoNumber(n: number): string {
  return `PO-${String(n).padStart(4, "0")}`;
}

/** Next number after the highest existing "PO-<n>" (other formats are ignored). */
export function nextPoNumber(existing: string[]): string {
  let max = 0;
  for (const s of existing) {
    const m = /^PO-(\d+)$/.exec(s.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return formatPoNumber(max + 1);
}

/** Status after a receive: nothing received -> keep sent; everything (or more) received -> received; otherwise partial. */
export function statusAfterReceive(lines: Array<{ orderedQty: number; receivedQty: number }>): PoStatus {
  const total = lines.reduce((s, l) => s + l.receivedQty, 0);
  if (total <= 0) return "sent";
  return lines.every((l) => l.receivedQty >= l.orderedQty - 1e-9) ? "received" : "partial";
}

export function poTotals(lines: PoLine[]) {
  let ordered = 0;
  let received = 0;
  let amount = 0;
  let unknownRates = 0;
  for (const l of lines) {
    ordered += l.orderedQty;
    received += l.receivedQty;
    if (l.rate == null) unknownRates++;
    else amount += l.orderedQty * l.rate;
  }
  return { ordered, received, pending: Math.max(0, ordered - received), amount: Math.round(amount * 100) / 100, unknownRates };
}

/** received - ordered (negative = short, positive = excess). */
export function lineVariance(l: { orderedQty: number; receivedQty: number }): number {
  return Math.round((l.receivedQty - l.orderedQty) * 100) / 100;
}

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** Plain-text purchase order for WhatsApp / copy / print. Labels are passed in so it can be localised. */
export function buildPoText(opts: {
  storeName: string;
  poNumber: string;
  supplierName: string | null;
  dateLabel: string;
  expectedLabel: string | null;
  lines: PoLine[];
  notes: string | null;
  labels: { title: string; to: string; date: string; expected: string; notes: string; thanks: string };
}): string {
  const { labels } = opts;
  const out: string[] = [];
  out.push(`*${labels.title} ${opts.poNumber}*`);
  out.push(opts.storeName);
  if (opts.supplierName) out.push(`${labels.to}: ${opts.supplierName}`);
  out.push(`${labels.date}: ${opts.dateLabel}`);
  if (opts.expectedLabel) out.push(`${labels.expected}: ${opts.expectedLabel}`);
  out.push("");
  opts.lines.forEach((l, i) => out.push(`${i + 1}. ${l.itemName} - ${formatQty(l.orderedQty)}`));
  if (opts.notes) {
    out.push("");
    out.push(`${labels.notes}: ${opts.notes}`);
  }
  out.push("");
  out.push(labels.thanks);
  return out.join("\n");
}
