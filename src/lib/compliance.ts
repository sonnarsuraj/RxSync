/** Pure compliance logic: schedule classification, narcotics balance, fridge range, CSV. No imports (unit-tested directly). */

export const DRUG_SCHEDULES = ["H", "H1", "X", "NDPS"] as const;
export type DrugSchedule = (typeof DRUG_SCHEDULES)[number];
/** "RX" = no schedule set but flagged prescription-required (fallback label in the register). */
export type RegisterSchedule = DrugSchedule | "RX";

export function isDrugSchedule(v: unknown): v is DrugSchedule {
  return typeof v === "string" && (DRUG_SCHEDULES as readonly string[]).includes(v);
}

/** Which register label a medicine falls under, or null when it does not belong in the schedule register. */
export function classifySchedule(drugSchedule: string | null | undefined, prescriptionRequired: boolean | null | undefined): RegisterSchedule | null {
  if (isDrugSchedule(drugSchedule)) return drugSchedule;
  return prescriptionRequired ? "RX" : null;
}

/** Narcotic / psychotropic registers cover Schedule X and NDPS items. */
export function isNarcoticSchedule(s: string | null | undefined): boolean {
  return s === "X" || s === "NDPS";
}

export type RegisterFlags = { missingDoctor: boolean; missingRegNo: boolean; complete: boolean };

export function registerFlags(doctorName: string | null | undefined, doctorRegNo: string | null | undefined): RegisterFlags {
  const missingDoctor = !doctorName || !doctorName.trim();
  const missingRegNo = !doctorRegNo || !doctorRegNo.trim();
  return { missingDoctor, missingRegNo, complete: !missingDoctor && !missingRegNo };
}

export type NarcoticsInput = {
  /** Units on hand right now. */
  currentStock: number;
  /** Purchased / sold from period start up to now (>= the in-period figures). */
  receivedSinceStart: number;
  soldSinceStart: number;
  /** Purchased / sold inside the chosen period. */
  receivedInPeriod: number;
  soldInPeriod: number;
};

/**
 * Opening is derived backwards from today's stock (stock now - received since start + sold since start), closing is
 * opening + received - sold. Manual stock adjustments are not in the ledger, so this is a derived figure.
 */
export function narcoticsBalance(i: NarcoticsInput): { opening: number; received: number; sold: number; closing: number } {
  const opening = i.currentStock - i.receivedSinceStart + i.soldSinceStart;
  return {
    opening,
    received: i.receivedInPeriod,
    sold: i.soldInPeriod,
    closing: opening + i.receivedInPeriod - i.soldInPeriod,
  };
}

// ---- Fridge ----------------------------------------------------------------
export const FRIDGE_MIN_C = 2;
export const FRIDGE_MAX_C = 8;
export type TempStatus = "ok" | "warn" | "alert";

/** In 2-8 C = ok; up to 1 C outside = amber warning; further out = red alert. */
export function tempStatus(c: number): TempStatus {
  if (c >= FRIDGE_MIN_C && c <= FRIDGE_MAX_C) return "ok";
  if (c >= FRIDGE_MIN_C - 1 && c <= FRIDGE_MAX_C + 1) return "warn";
  return "alert";
}

export type FridgeDay = { day: string; min: number | null; max: number | null; avg: number | null; count: number };

/** Per IST day min/max/avg for the `days` days ending at `todayKey` (oldest first). */
export function fridgeDailySeries(readings: { recorded_at: string; temperature_c: number | string }[], todayKey: string, days = 14): FridgeDay[] {
  const IST = 5.5 * 3600_000;
  const end = Date.parse(`${todayKey}T00:00:00Z`);
  const out: FridgeDay[] = [];
  const buckets = new Map<string, number[]>();
  for (const r of readings) {
    const key = new Date(Date.parse(r.recorded_at) + IST).toISOString().slice(0, 10);
    const arr = buckets.get(key) ?? [];
    arr.push(Number(r.temperature_c));
    buckets.set(key, arr);
  }
  for (let i = days - 1; i >= 0; i--) {
    const key = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    const v = buckets.get(key) ?? [];
    out.push({
      day: key,
      count: v.length,
      min: v.length ? Math.min(...v) : null,
      max: v.length ? Math.max(...v) : null,
      avg: v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null,
    });
  }
  return out;
}

// ---- CSV -------------------------------------------------------------------
export function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas in free text.
  const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

// ---- Period ----------------------------------------------------------------
export type Period = { fromKey: string; toKey: string; fromIso: string; toIso: string; todayKey: string; days: number; custom: boolean };

const DAY = 86_400_000;
const IST_MS = 5.5 * 3600_000;
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** IST-correct reporting window from `?from=&to=` or `?days=` (max 366 days). */
export function periodRange(sp: { from?: unknown; to?: unknown; days?: unknown }, defaultDays: number, now: Date = new Date()): Period {
  const todayKey = new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);
  const from = typeof sp.from === "string" ? sp.from : "";
  const to = typeof sp.to === "string" ? sp.to : "";
  let fromKey: string;
  let toKey: string;
  let custom = false;
  const span = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY) + 1;
  if (KEY_RE.test(from) && KEY_RE.test(to) && !Number.isNaN(Date.parse(from)) && !Number.isNaN(Date.parse(to)) && from <= to && span(from, to) <= 366) {
    fromKey = from;
    toKey = to;
    custom = true;
  } else {
    const n = typeof sp.days === "string" ? parseInt(sp.days, 10) : NaN;
    const days = Number.isFinite(n) && n >= 1 ? Math.min(n, 366) : defaultDays;
    toKey = todayKey;
    fromKey = new Date(Date.parse(`${todayKey}T00:00:00Z`) - (days - 1) * DAY).toISOString().slice(0, 10);
  }
  return {
    fromKey,
    toKey,
    todayKey,
    fromIso: new Date(`${fromKey}T00:00:00+05:30`).toISOString(),
    toIso: new Date(`${toKey}T23:59:59.999+05:30`).toISOString(),
    days: span(fromKey, toKey),
    custom,
  };
}
