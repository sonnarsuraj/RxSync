// Pure maths for the stock insight pages (/dashboard/insights/{dead-stock,abc,valuation,expiry-markdown}).
// No React / Supabase imports so it can be tested with plain node: `node scripts/test-stock-insights.cjs`.
// Money is rounded to 2 decimals only at the edges; sums are accumulated unrounded then rounded once.

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 5.5 * 3_600_000;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Calendar day (YYYY-MM-DD) in IST for an instant. */
export function istDateKey(value: Date | string | number): string {
  const d = new Date(value);
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Whole calendar days from `fromKey` to `toKey` (both YYYY-MM-DD). Negative when `toKey` is earlier. */
export function dayDiff(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / DAY_MS);
}

/** Start instant (UTC) of the IST day `days` days before today's IST day. */
export function istDaysAgoStart(days: number, now: Date = new Date()): Date {
  const todayKey = istDateKey(now);
  return new Date(Date.parse(`${todayKey}T00:00:00Z`) - days * DAY_MS - IST_OFFSET_MS);
}

// ---------------------------------------------------------------------------------------------------------------------
// Dead stock
// ---------------------------------------------------------------------------------------------------------------------

export type DeadStockMedicine = { id: number; name: string; selling_price: number; unit_label?: string | null; company?: string | null };
export type DeadStockBatch = { medicine_id: number; quantity_on_hand: number; purchase_price?: number | null };

export type DeadStockRow = {
  id: number;
  name: string;
  unit: string;
  onHand: number;
  /** IST date (YYYY-MM-DD) of the last completed sale, null = no sale inside the look-back window. */
  lastSold: string | null;
  /** Days since the last sale; null when never sold inside the look-back window. */
  idleDays: number | null;
  /** At cost when `useCost`, else at selling price. */
  value: number;
  sellingValue: number;
  costValue: number | null;
};

/**
 * Medicines with stock on hand and no sale in the last `days` days.
 * `lastSoldByMedicine` maps medicine id -> ISO timestamp of its most recent completed sale (inside the look-back window).
 * `useCost` = role may see purchase prices; value is then cost, otherwise selling price. Sorted by value, biggest first.
 */
export function buildDeadStock(args: {
  medicines: DeadStockMedicine[];
  batches: DeadStockBatch[];
  lastSoldByMedicine: Map<number, string>;
  /** Medicines with at least one completed sale inside the window: never dead, whatever lastSoldByMedicine says. */
  soldRecently?: Set<number>;
  days: number;
  useCost: boolean;
  now?: Date;
}): { rows: DeadStockRow[]; totalValue: number; totalSellingValue: number; totalUnits: number } {
  const { medicines, batches, lastSoldByMedicine, soldRecently, days, useCost } = args;
  const todayKey = istDateKey(args.now ?? new Date());

  const stock = new Map<number, { qty: number; cost: number; hasCost: boolean }>();
  for (const b of batches) {
    if (!(b.quantity_on_hand > 0)) continue;
    const s = stock.get(b.medicine_id) ?? { qty: 0, cost: 0, hasCost: true };
    s.qty += b.quantity_on_hand;
    if (b.purchase_price == null) s.hasCost = false;
    else s.cost += b.quantity_on_hand * b.purchase_price;
    stock.set(b.medicine_id, s);
  }

  const rows: DeadStockRow[] = [];
  for (const m of medicines) {
    const s = stock.get(m.id);
    if (!s || s.qty <= 0) continue;
    if (soldRecently?.has(m.id)) continue;
    const last = lastSoldByMedicine.get(m.id) ?? null;
    const lastKey = last ? istDateKey(last) : null;
    const idle = lastKey ? Math.max(0, dayDiff(lastKey, todayKey)) : null;
    if (idle !== null && idle < days) continue; // sold recently, not dead
    const sellingValue = s.qty * m.selling_price;
    const costValue = useCost && s.hasCost ? s.cost : null;
    rows.push({
      id: m.id,
      name: m.name,
      unit: m.unit_label || "unit",
      onHand: s.qty,
      lastSold: lastKey,
      idleDays: idle,
      value: round2(useCost && costValue !== null ? costValue : sellingValue),
      sellingValue: round2(sellingValue),
      costValue: costValue === null ? null : round2(costValue),
    });
  }
  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  return {
    rows,
    totalValue: round2(rows.reduce((t, r) => t + r.value, 0)),
    totalSellingValue: round2(rows.reduce((t, r) => t + r.sellingValue, 0)),
    totalUnits: rows.reduce((t, r) => t + r.onHand, 0),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// ABC analysis
// ---------------------------------------------------------------------------------------------------------------------

export type AbcClass = "A" | "B" | "C";
export type AbcInput = { id: number | string; name: string; value: number };
export type AbcRow = AbcInput & { share: number; cumulativeShare: number; cls: AbcClass };

/** A = items up to and including the one that crosses 80 % cumulative share, B = up to 95 %, C = the rest. */
export function classifyAbc(items: AbcInput[], cutA = 0.8, cutB = 0.95): { rows: AbcRow[]; total: number } {
  const positive = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const total = positive.reduce((t, i) => t + i.value, 0);
  const rows: AbcRow[] = [];
  let running = 0;
  for (const item of positive) {
    const before = total > 0 ? running / total : 0; // share consumed BEFORE this item
    running += item.value;
    // An item belongs to A while the share before it is still under the A cut, so the item that crosses 80 % stays in A.
    const cls: AbcClass = before < cutA - 1e-9 ? "A" : before < cutB - 1e-9 ? "B" : "C";
    rows.push({ ...item, share: total > 0 ? item.value / total : 0, cumulativeShare: total > 0 ? running / total : 0, cls });
  }
  return { rows, total };
}

export function abcSummary(rows: AbcRow[]): Record<AbcClass, { count: number; value: number; share: number }> {
  const total = rows.reduce((t, r) => t + r.value, 0);
  const out = { A: { count: 0, value: 0, share: 0 }, B: { count: 0, value: 0, share: 0 }, C: { count: 0, value: 0, share: 0 } };
  for (const r of rows) {
    out[r.cls].count += 1;
    out[r.cls].value += r.value;
  }
  for (const c of ["A", "B", "C"] as const) {
    out[c].value = round2(out[c].value);
    out[c].share = total > 0 ? out[c].value / total : 0;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Valuation
// ---------------------------------------------------------------------------------------------------------------------

export type ValuationLine = {
  medicineId: number;
  name: string;
  company: string | null;
  category: string | null;
  qty: number;
  sellingPrice: number;
  /** null when the role may not see purchase prices. */
  purchasePrice: number | null;
};

export type ValuationGroup = { key: string; units: number; items: number; cost: number | null; selling: number };

function groupBy(lines: ValuationLine[], keyOf: (l: ValuationLine) => string, fallback: string): ValuationGroup[] {
  const map = new Map<string, { units: number; items: Set<number>; cost: number; hasCost: boolean; selling: number }>();
  for (const l of lines) {
    const key = keyOf(l).trim() || fallback;
    const g = map.get(key) ?? { units: 0, items: new Set<number>(), cost: 0, hasCost: true, selling: 0 };
    g.units += l.qty;
    g.items.add(l.medicineId);
    g.selling += l.qty * l.sellingPrice;
    if (l.purchasePrice == null) g.hasCost = false;
    else g.cost += l.qty * l.purchasePrice;
    map.set(key, g);
  }
  return [...map.entries()]
    .map(([key, g]) => ({ key, units: g.units, items: g.items.size, cost: g.hasCost ? round2(g.cost) : null, selling: round2(g.selling) }))
    .sort((a, b) => (b.cost ?? b.selling) - (a.cost ?? a.selling) || a.key.localeCompare(b.key));
}

/** One line per batch with stock. Rolls up by medicine, category and company; totals; top items. */
export function buildValuation(lines: ValuationLine[], topN = 10) {
  const live = lines.filter((l) => l.qty > 0);
  const costVisible = live.length > 0 && live.every((l) => l.purchasePrice != null);
  const totalSelling = round2(live.reduce((t, l) => t + l.qty * l.sellingPrice, 0));
  const totalCost = costVisible ? round2(live.reduce((t, l) => t + l.qty * (l.purchasePrice as number), 0)) : null;

  // by medicine (all batches merged)
  const byMed = new Map<number, ValuationLine & { cost: number | null; selling: number; hasCost: boolean }>();
  for (const l of live) {
    const cur = byMed.get(l.medicineId) ?? { ...l, qty: 0, cost: 0, selling: 0, hasCost: true };
    cur.qty += l.qty;
    cur.selling += l.qty * l.sellingPrice;
    if (l.purchasePrice == null) cur.hasCost = false;
    else cur.cost = (cur.cost ?? 0) + l.qty * l.purchasePrice;
    byMed.set(l.medicineId, cur);
  }
  const items = [...byMed.values()]
    .map((m) => ({
      medicineId: m.medicineId,
      name: m.name,
      company: m.company,
      category: m.category,
      qty: m.qty,
      cost: m.hasCost ? round2(m.cost as number) : null,
      selling: round2(m.selling),
    }))
    .sort((a, b) => (b.cost ?? b.selling) - (a.cost ?? a.selling) || a.name.localeCompare(b.name));

  return {
    totalCost,
    totalSelling,
    totalUnits: live.reduce((t, l) => t + l.qty, 0),
    itemCount: items.length,
    potentialMargin: totalCost === null ? null : round2(totalSelling - totalCost),
    byCategory: groupBy(live, (l) => l.category ?? "", "Uncategorised"),
    byCompany: groupBy(live, (l) => l.company ?? "", "Unspecified"),
    items,
    top: items.slice(0, topN),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Expiry markdown suggestions (read-only; nothing is ever written back to prices)
// ---------------------------------------------------------------------------------------------------------------------

/** Suggested discount % by days left to expiry: <=30: 40, <=60: 25, <=90: 15, else 10. */
export function markdownTier(daysLeft: number): number {
  if (daysLeft <= 30) return 40;
  if (daysLeft <= 60) return 25;
  if (daysLeft <= 90) return 15;
  return 10;
}

export type CostFloor = "applied" | "ok" | "unknown";

/**
 * Suggested clearance price. Never below cost when cost is known (floor applied, discount shrinks accordingly);
 * if the shelf price itself is at or below cost there is nothing to discount, so the shelf price is kept.
 * When cost is hidden from the role the price is the plain tier price and `costFloor` is "unknown" ("check cost").
 */
export function suggestMarkdown(args: { sellingPrice: number; cost: number | null; daysLeft: number }) {
  const { sellingPrice, cost, daysLeft } = args;
  const tierPct = markdownTier(daysLeft);
  let price = round2(sellingPrice * (1 - tierPct / 100));
  let costFloor: CostFloor = "unknown";
  if (cost != null) {
    costFloor = "ok";
    if (price < cost) {
      price = round2(Math.min(sellingPrice, cost));
      costFloor = "applied";
    }
  }
  const effectivePct = sellingPrice > 0 ? Math.round((1 - price / sellingPrice) * 1000) / 10 : 0;
  return { tierPct, price, effectivePct, costFloor };
}

export type ExpiryBatchInput = {
  batchId: number;
  medicineId: number;
  name: string;
  batchNo: string;
  expiry: string; // YYYY-MM-DD
  qty: number;
  sellingPrice: number;
  cost: number | null;
};

export type ExpiryMarkdownRow = ExpiryBatchInput & {
  daysLeft: number;
  tierPct: number;
  suggestedPrice: number;
  effectivePct: number;
  costFloor: CostFloor;
  recovery: number;
  atCost: number | null;
  atSelling: number;
};

/** Batches expiring in [minDays, maxDays] with stock. Sorted by days left, then by recovery. */
export function buildExpiryMarkdown(batches: ExpiryBatchInput[], now: Date = new Date(), minDays = 1, maxDays = 120) {
  const todayKey = istDateKey(now);
  const rows: ExpiryMarkdownRow[] = [];
  for (const b of batches) {
    if (!(b.qty > 0)) continue;
    const daysLeft = dayDiff(todayKey, b.expiry);
    if (daysLeft < minDays || daysLeft > maxDays) continue;
    const s = suggestMarkdown({ sellingPrice: b.sellingPrice, cost: b.cost, daysLeft });
    rows.push({
      ...b,
      daysLeft,
      tierPct: s.tierPct,
      suggestedPrice: s.price,
      effectivePct: s.effectivePct,
      costFloor: s.costFloor,
      recovery: round2(b.qty * s.price),
      atCost: b.cost == null ? null : round2(b.qty * b.cost),
      atSelling: round2(b.qty * b.sellingPrice),
    });
  }
  rows.sort((a, b) => a.daysLeft - b.daysLeft || b.recovery - a.recovery);
  const costVisible = rows.length > 0 && rows.every((r) => r.atCost != null);
  return {
    rows,
    totalRecovery: round2(rows.reduce((t, r) => t + r.recovery, 0)),
    totalAtSelling: round2(rows.reduce((t, r) => t + r.atSelling, 0)),
    totalAtCost: costVisible ? round2(rows.reduce((t, r) => t + (r.atCost as number), 0)) : null,
    units: rows.reduce((t, r) => t + r.qty, 0),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------------------------------------------------

/** Quotes every cell; doubles quotes; neutralises leading = + - @ (spreadsheet formula injection) with a tab. */
export function csvCell(value: string | number | null | undefined): string {
  const s = value == null ? "" : String(value);
  const escaped = s.replace(/"/g, '""');
  // Spreadsheet formula guard: a leading = + - @ in TEXT gets a tab, but plain numbers such as -9960.00 must stay numbers.
  const isPlainNumber = /^-?\d+(\.\d+)?$/.test(s);
  const safe = typeof value === "string" && !isPlainNumber && /^[=+\-@]/.test(escaped) ? `\t${escaped}` : escaped;
  return `"${safe}"`;
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
