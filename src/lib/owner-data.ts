// Server-side loaders for the owner tools (digest, store health, monthly target). Every query goes through the
// signed-in user's Supabase client, so row-level security keeps it to their own store; store_id is filtered as well.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getStartOfTodayIST } from "@/lib/date-utils";
import { istDateKey } from "@/lib/targets";
import { buildDigest, type Digest } from "@/lib/digest";
import { detectAnomalies, type AnomalyBill, type CashVariance } from "@/lib/anomalies";
import { computeHealth, type HealthInput, type HealthResult } from "@/lib/health-score";
import { licenceStatus } from "@/lib/licence-status";
import { computeTargetProgress, monthRangeUtc, monthStartKey, type TargetProgress } from "@/lib/targets";
import type { CounterSale } from "@/lib/dashboard-counter";

const DAY_MS = 86_400_000;

/** Lets a query with embedded relations (whose inferred types are arrays) be read through fetchAllRows with an explicit row type. */
async function page<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const r = await q;
  return { data: r.data as T[] | null, error: r.error };
}

type SaleRow = AnomalyBill & CounterSale & { sale_date: string };

export async function loadDigest(supabase: SupabaseClient, storeId: number, now: Date = new Date()): Promise<Digest> {
  const start = getStartOfTodayIST(now);
  const startIso = start.toISOString();
  const endIso = new Date(start.getTime() + DAY_MS).toISOString();
  const today = istDateKey(now);
  const lwStart = new Date(start.getTime() - 7 * DAY_MS);
  const lwStartIso = lwStart.toISOString();
  const lwEndIso = new Date(lwStart.getTime() + DAY_MS).toISOString();

  const saleCols =
    "id, sale_number, sale_date, status, subtotal, cgst_amount, sgst_amount, igst_amount, discount_amount, total, amount_paid, payment_mode, cash_portion, edit_count, last_edited_at, cancelled_at";

  const [salesRes, lastWeekRes, udhaarRes, itemsRes, lowRes, expRes, cashRes] = await Promise.all([
    // Bills of today, plus older/other bills cancelled or edited today.
    fetchAllRows<SaleRow>((from, to) =>
      supabase
        .from("sales")
        .select(saleCols)
        .eq("store_id", storeId)
        .or(`sale_date.gte.${startIso},cancelled_at.gte.${startIso},last_edited_at.gte.${startIso}`)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<CounterSale>((from, to) =>
      supabase
        .from("sales")
        .select("total, amount_paid, payment_mode, cash_portion")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", lwStartIso)
        .lt("sale_date", lwEndIso)
        .order("id")
        .range(from, to),
    ),
    supabase.from("customer_credit_transactions").select("amount").eq("store_id", storeId).or("type.eq.payment,and(type.eq.adjustment,reversal_of.not.is.null,amount.gt.0)").gte("created_at", startIso),
    fetchAllRows<{ sale_id: number; discount_percent: number | string | null; quantity: number; medicines: { name: string } | null; sales: { status: string; sale_date: string } | null }>((from, to) =>
      page(
        supabase
        .from("sale_items")
        .select("id, sale_id, discount_percent, quantity, medicines(name), sales!inner(status, sale_date)")
        .eq("sales.store_id", storeId)
        .eq("sales.status", "completed")
        .gte("sales.sale_date", startIso)
        .lt("sales.sale_date", endIso)
        .order("id")
        .range(from, to),
      ),
    ),
    supabase.from("v_low_stock").select("*", { count: "exact", head: true }).eq("store_id", storeId),
    supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).eq("store_id", storeId).lte("days_to_expiry", 30),
    // Only exists once the accounts migration is applied; any error simply means "no day-close to compare".
    supabase.from("cash_book_days").select("day, expected_cash, counted_cash").eq("store_id", storeId).eq("day", today).maybeSingle(),
  ]);

  const rows = salesRes.data;
  // Biggest per-item discount per bill today (bill-level discount_amount does not include item discounts).
  const lineDiscountBySale = new Map<number, number>();
  for (const it of itemsRes.data) {
    const p = Number(it.discount_percent ?? 0);
    if (p > (lineDiscountBySale.get(it.sale_id) ?? 0)) lineDiscountBySale.set(it.sale_id, p);
  }
  const isToday = (r: SaleRow) => r.sale_date >= startIso && r.sale_date < endIso;
  const todaySales = rows.filter((r) => isToday(r) && r.status === "completed");
  const anomalyBills: AnomalyBill[] = rows
    .filter((r) => {
      if (isToday(r)) return true;
      // Not a bill of today: only matters when it was cancelled or edited today.
      return (r.cancelled_at != null && r.cancelled_at >= startIso) || (r.last_edited_at != null && r.last_edited_at >= startIso);
    })
    .map((r) => ({
      ...r,
      // A bill from another day edited today is not a "today's discount" question, and only flag edits made today.
      discount_amount: isToday(r) ? r.discount_amount : 0,
      max_line_discount_pct: isToday(r) ? (lineDiscountBySale.get(r.id) ?? 0) : 0,
      edit_count: r.last_edited_at != null && r.last_edited_at >= startIso ? r.edit_count : 0,
      // A bill from another day only counts as cancelled when it was cancelled today.
      status: r.status === "cancelled" && !(r.cancelled_at != null && r.cancelled_at >= startIso) && !isToday(r) ? "completed" : r.status,
    }));

  let cashVariance: CashVariance | null = null;
  const cb = cashRes.error ? null : cashRes.data;
  if (cb) cashVariance = { date: today, expected: Number(cb.expected_cash), counted: Number(cb.counted_cash) };

  const udhaarCollected = (udhaarRes.data ?? []).reduce((s, r) => s - Number(r.amount), 0);

  return buildDigest({
    date: today,
    todaySales,
    lastWeekSales: lastWeekRes.data,
    udhaarCollected,
    topItems: itemsRes.data.map((i) => ({ name: i.medicines?.name ?? "", quantity: i.quantity })),
    lowStockCount: lowRes.count ?? 0,
    expiring30Count: expRes.count ?? 0,
    anomalies: detectAnomalies({ bills: anomalyBills, cashVariance }),
  });
}

export async function loadHealth(supabase: SupabaseClient, storeId: number, now: Date = new Date()): Promise<HealthResult> {
  const sixtyAgo = new Date(now.getTime() - 60 * DAY_MS).toISOString();
  const thirtyAgoMs = now.getTime() - 30 * DAY_MS;
  const [activeRes, lowRes, batchesRes, custRes, salesRes, licRes] = await Promise.all([
    supabase.from("medicines").select("*", { count: "exact", head: true }).eq("store_id", storeId).eq("is_active", true),
    supabase.from("v_low_stock").select("*", { count: "exact", head: true }).eq("store_id", storeId),
    fetchAllRows<{ quantity_on_hand: number; purchase_price: number | null; expiry_date: string }>((from, to) =>
      supabase
        .from("v_medicine_batches")
        .select("id, quantity_on_hand, purchase_price, expiry_date")
        .eq("store_id", storeId)
        .gt("quantity_on_hand", 0)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{ credit_balance: number }>((from, to) =>
      supabase.from("customers").select("id, credit_balance").eq("store_id", storeId).gt("credit_balance", 0).order("id").range(from, to),
    ),
    fetchAllRows<{ sale_date: string; total: number }>((from, to) =>
      supabase
        .from("sales")
        .select("id, sale_date, total")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", sixtyAgo)
        .order("id")
        .range(from, to),
    ),
    supabase.from("store_licences").select("expires_on").eq("store_id", storeId).limit(200),
  ]);

  const todayKey = istDateKey(now);
  const cutoff60 = new Date(Date.parse(`${todayKey}T00:00:00Z`) + 60 * DAY_MS).toISOString().slice(0, 10);
  let stockValue = 0;
  let expiringValue60 = 0;
  for (const b of batchesRes.data) {
    // Purchase price is hidden (null) for roles without cost access; count each unit as 1 then so the share still means something.
    const unit = b.purchase_price == null ? 1 : Number(b.purchase_price);
    const value = Number(b.quantity_on_hand) * unit;
    stockValue += value;
    if (String(b.expiry_date).slice(0, 10) <= cutoff60) expiringValue60 += value;
  }

  let sales30 = 0;
  let salesPrev30 = 0;
  for (const s of salesRes.data) {
    if (new Date(s.sale_date).getTime() >= thirtyAgoMs) sales30 += Number(s.total);
    else salesPrev30 += Number(s.total);
  }

  let licences: HealthInput["licences"] = null;
  if (!licRes.error && licRes.data) {
    licences = { valid: 0, expiring: 0, expired: 0 };
    for (const l of licRes.data as { expires_on: string }[]) {
      const st = licenceStatus(l.expires_on, todayKey).status;
      if (st === "valid") licences.valid += 1;
      else if (st === "expiring") licences.expiring += 1;
      else licences.expired += 1;
    }
  }

  return computeHealth({
    activeMedicines: activeRes.count ?? 0,
    lowStockMedicines: lowRes.count ?? 0,
    stockValue,
    expiringValue60,
    udhaarBalance: custRes.data.reduce((s, c) => s + Number(c.credit_balance), 0),
    sales30,
    salesPrev30,
    licences,
  });
}

export type MonthlyTarget = { monthKey: string; target: number; progress: TargetProgress } | null;

/** The target for the current IST month with progress, or null when none is set (or the table is unavailable). */
export async function loadTargetProgress(supabase: SupabaseClient, storeId: number, now: Date = new Date()): Promise<MonthlyTarget> {
  const monthKey = monthStartKey(now);
  const { data, error } = await supabase.from("store_targets").select("target_amount").eq("store_id", storeId).eq("month", monthKey).maybeSingle();
  if (error || !data) return null;
  const { startIso, endIso } = monthRangeUtc(monthKey);
  const sales = await fetchAllRows<{ total: number }>((from, to) =>
    supabase
      .from("sales")
      .select("id, total")
      .eq("store_id", storeId)
      .eq("status", "completed")
      .gte("sale_date", startIso)
      .lt("sale_date", endIso)
      .order("id")
      .range(from, to),
  );
  const achieved = sales.data.reduce((s, r) => s + Number(r.total), 0);
  const target = Number(data.target_amount);
  return { monthKey, target, progress: computeTargetProgress({ target, achieved, monthKey, todayKey: istDateKey(now) }) };
}
