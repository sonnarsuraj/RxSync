"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { getStartOfTodayIST, todayKeyIST } from "@/lib/date-utils";
import { collectedByMode, paymentModeLabel } from "@/lib/payment-split";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  closestMatches,
  salesPeriodRange,
  type CustomerBillsData,
  type MedicineBatchesData,
  type PaymentSplitData,
  type PeriodSalesData,
  type SalesPeriod,
} from "@/lib/chat-answers";

// Plain Server Actions mirroring api/chat/route.ts's read-only AI tools
// (getLowStockItems, getExpiringBatches, getTodaySalesSummary, searchMedicineStock,
// searchCustomerBalance) — field for field. These exist so the chat widget's "quick actions"
// and offline/instant hybrid pre-routing can show the same verified data instantly with 0ms
// latency, 0 LLM tokens, and operational availability even when the assistant is resting.
// The widget injects their output directly into a locally-built message with a tool-part
// shaped exactly like the real tool's output, so ChatToolResult renders it unmodified.

export async function getQuickLowStock() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { items: [], note: "No store selected." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_low_stock")
    .select("medicine_id, name, unit_label, total_quantity_on_hand, reorder_level")
    .eq("store_id", profile.store_id)
    .order("total_quantity_on_hand")
    .limit(10);
  if (error) return { error: "Could not fetch low-stock items." };
  if (!data?.length) return { items: [], note: "Nothing is currently low on stock." };
  return {
    items: data.map((row) => ({
      medicineId: row.medicine_id,
      name: row.name,
      quantityOnHand: `${row.total_quantity_on_hand} ${row.unit_label}`,
      reorderLevel: row.reorder_level,
    })),
  };
}

export async function getQuickExpiringBatches() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { batches: [], note: "No store selected." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_expiring_batches")
    .select("medicine_name, days_to_expiry")
    .eq("store_id", profile.store_id)
    .lte("days_to_expiry", 30)
    .order("days_to_expiry")
    .limit(15);
  if (error) return { error: "Could not fetch expiring batches." };
  if (!data?.length) return { batches: [], note: "Nothing is expiring in that window." };
  return {
    batches: data.map((row) => ({
      medicineName: row.medicine_name,
      daysToExpiry: row.days_to_expiry,
    })),
  };
}

export async function getQuickTodaySales() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { salesCount: 0, totalRevenue: formatCurrency(0) };

  const supabase = await createClient();
  // IST (UTC+5:30) start of day — prevents the 12:00 AM–5:30 AM IST drop-off on UTC servers.
  const startOfToday = getStartOfTodayIST();
  const { data, error } = await supabase
    .from("sales")
    .select("total")
    .eq("store_id", profile.store_id)
    .eq("status", "completed")
    .gte("sale_date", startOfToday.toISOString());
  if (error) return { error: "Could not fetch today's sales." };
  const total = (data ?? []).reduce((sum, row) => sum + Number(row.total), 0);
  return { salesCount: data?.length ?? 0, totalRevenue: formatCurrency(total) };
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

// `_` and `%` are ILIKE wildcards and `,()` break PostgREST's or() syntax: drop them before searching.
function cleanSearch(raw: string): string {
  return raw.replace(/[,()%_*\\]/g, " ").replace(/\s+/g, " ").trim();
}

function searchWords(q: string): string[] {
  return q.split(" ").filter(Boolean).slice(0, 4);
}

type MedicineHit = { id: number; name: string; unit_label: string };

/**
 * Active medicines whose name contains every typed word (any order: "650 dolo" finds "Dolo 650").
 * Nothing found → the closest names by spelling ("dollo" → "Dolo 650"), flagged `fuzzy`.
 */
async function findMedicines(
  supabase: ServerClient,
  storeId: number,
  q: string,
  limit = 5,
): Promise<{ rows: MedicineHit[]; fuzzy: boolean; error?: string }> {
  let query = supabase.from("medicines").select("id, name, unit_label").eq("store_id", storeId).eq("is_active", true);
  for (const word of searchWords(q)) query = query.ilike("name", `%${word}%`);
  const { data, error } = await query.order("name").order("id").limit(limit).returns<MedicineHit[]>();
  if (error) return { rows: [], fuzzy: false, error: "Could not search medicines." };
  if (data?.length) return { rows: data, fuzzy: false };

  // Typos rarely touch the first letters: compare against names sharing the first two, then the first one.
  for (const prefixLength of [2, 1]) {
    const prefix = q.slice(0, prefixLength);
    if (prefix.length < prefixLength) continue;
    const { data: candidates, error: candidateError } = await supabase
      .from("medicines")
      .select("id, name, unit_label")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .ilike("name", `${prefix}%`)
      .order("name")
      .order("id")
      .limit(1000)
      .returns<MedicineHit[]>();
    if (candidateError) return { rows: [], fuzzy: false, error: "Could not search medicines." };
    const best = closestMatches(q, candidates ?? [], 3);
    if (best.length) return { rows: best, fuzzy: true };
  }
  return { rows: [], fuzzy: false };
}

type CustomerHit = { id: number; name: string; phone: string | null; credit_balance: number | string };

/** Customers by phone (4+ digits) or by name words, with the same spelling fallback as medicines. */
async function findCustomers(
  supabase: ServerClient,
  storeId: number,
  q: string,
  limit = 5,
): Promise<{ rows: CustomerHit[]; fuzzy: boolean; error?: string }> {
  const allDigits = q.replace(/\D/g, "");
  // "+91 98765 43210" is stored as "9876543210": search the local number.
  const digits = allDigits.length > 10 && allDigits.startsWith("91") ? allDigits.slice(-10) : allDigits;
  let query = supabase.from("customers").select("id, name, phone, credit_balance").eq("store_id", storeId);
  if (digits.length >= 4 && allDigits.length === q.replace(/[\s+-]/g, "").length) {
    query = query.ilike("phone", `%${digits}%`);
  } else {
    for (const word of searchWords(q)) query = query.ilike("name", `%${word}%`);
  }
  const { data, error } = await query.order("name").order("id").limit(limit).returns<CustomerHit[]>();
  if (error) return { rows: [], fuzzy: false, error: "Could not search customers." };
  if (data?.length || digits.length >= 4) return { rows: data ?? [], fuzzy: false };

  for (const prefixLength of [2, 1]) {
    const prefix = q.slice(0, prefixLength);
    if (prefix.length < prefixLength) continue;
    const { data: candidates, error: candidateError } = await supabase
      .from("customers")
      .select("id, name, phone, credit_balance")
      .eq("store_id", storeId)
      .ilike("name", `${prefix}%`)
      .order("name")
      .order("id")
      .limit(1000)
      .returns<CustomerHit[]>();
    if (candidateError) return { rows: [], fuzzy: false, error: "Could not search customers." };
    const best = closestMatches(q, candidates ?? [], 3);
    if (best.length) return { rows: best, fuzzy: true };
  }
  return { rows: [], fuzzy: false };
}

function fuzzyNote(q: string) {
  return `No exact match for "${q}". Closest:`;
}

export async function getQuickMedicineStock(rawQuery: string) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { medicines: [], note: "No store selected." };

  const q = cleanSearch(rawQuery);
  if (!q) return { medicines: [], note: "No usable search text." };

  const supabase = await createClient();
  const found = await findMedicines(supabase, profile.store_id, q);
  if (found.error) return { error: found.error };
  const medicines = found.rows;
  if (!medicines.length) return { medicines: [], note: "No matching medicine found." };

  const { data: batches, error: batchError } = await supabase
    .from("medicine_batches")
    .select("medicine_id, quantity_on_hand")
    .eq("store_id", profile.store_id)
    .in("medicine_id", medicines.map((m) => m.id));

  if (batchError) return { error: "Could not fetch stock levels." };

  const stockByMedicineId = new Map<number, number>();
  for (const batch of batches ?? []) {
    stockByMedicineId.set(
      batch.medicine_id,
      (stockByMedicineId.get(batch.medicine_id) ?? 0) + Number(batch.quantity_on_hand),
    );
  }

  return {
    ...(found.fuzzy ? { fuzzy: true, note: fuzzyNote(q) } : {}),
    medicines: medicines.map((m) => ({
      id: m.id,
      name: m.name,
      quantityOnHand: `${stockByMedicineId.get(m.id) ?? 0} ${m.unit_label}`,
    })),
  };
}

export async function getQuickCustomerBalance(rawQuery: string) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { customers: [], note: "No store selected." };

  const q = cleanSearch(rawQuery);
  if (!q) return { customers: [], note: "No usable search text." };

  const supabase = await createClient();
  const found = await findCustomers(supabase, profile.store_id, q);
  if (found.error) return { error: found.error };
  if (!found.rows.length) return { customers: [], note: "No matching customer found." };

  return {
    ...(found.fuzzy ? { fuzzy: true, note: fuzzyNote(q) } : {}),
    customers: found.rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      outstandingBalance: formatCurrency(Number(row.credit_balance)),
    })),
  };
}

const SALES_PERIODS: readonly SalesPeriod[] = ["yesterday", "week", "month", "last7"];

/** Completed bills and their total for a period, plus the comparable earlier period (all rows, not the first 1000). */
export async function getQuickSalesForPeriod(period: SalesPeriod): Promise<PeriodSalesData | { error: string }> {
  if (!SALES_PERIODS.includes(period)) return { error: "Unknown period." };
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { error: "No store selected." };
  const storeId = profile.store_id;

  const range = salesPeriodRange(period);
  const supabase = await createClient();
  const sumBetween = async (from: Date, to: Date) => {
    const { data, error } = await fetchAllRows<{ id: number; total: number | string }>((start, end) =>
      supabase
        .from("sales")
        .select("id, total")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", from.toISOString())
        .lt("sale_date", to.toISOString())
        .order("id")
        .range(start, end),
    );
    return { count: data.length, total: Math.round(data.reduce((s, r) => s + Number(r.total), 0) * 100) / 100, error };
  };

  const [current, previous] = await Promise.all([sumBetween(range.from, range.to), sumBetween(range.prevFrom, range.prevTo)]);
  if (current.error || previous.error) return { error: "Could not fetch sales." };
  return { period, count: current.count, total: current.total, prevCount: previous.count, prevTotal: previous.total };
}

/** Today's completed bills split by how they were paid (same rule as Daily collection: lib/payment-split.ts). */
export async function getQuickPaymentSplitToday(): Promise<PaymentSplitData | { error: string }> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { error: "No store selected." };
  const storeId = profile.store_id;

  const supabase = await createClient();
  const { data, error } = await fetchAllRows<{ id: number; total: number | string; amount_paid: number | string; payment_mode: string; cash_portion: number | string | null }>(
    (start, end) =>
      supabase
        .from("sales")
        .select("id, total, amount_paid, payment_mode, cash_portion")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", getStartOfTodayIST().toISOString())
        .order("id")
        .range(start, end),
  );
  if (error) return { error: "Could not fetch today's payments." };

  const out: PaymentSplitData = { count: data.length, cash: 0, upi: 0, card: 0, credit: 0 };
  for (const sale of data) {
    const c = collectedByMode(sale);
    out.cash += c.cash;
    out.upi += c.upi;
    out.card += c.card;
    out.credit += c.credit;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { ...out, cash: r2(out.cash), upi: r2(out.upi), card: r2(out.card), credit: r2(out.credit) };
}

/** A medicine's batches that still have stock, earliest expiry first, with MRP. */
export async function getQuickMedicineBatches(rawQuery: string): Promise<MedicineBatchesData | { error: string }> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { error: "No store selected." };
  const today = todayKeyIST();

  const q = cleanSearch(rawQuery);
  if (!q) return { today, fuzzy: false, medicines: [] };

  const supabase = await createClient();
  const found = await findMedicines(supabase, profile.store_id, q, 3);
  if (found.error) return { error: found.error };
  if (!found.rows.length) return { today, fuzzy: false, medicines: [] };

  const { data: batches, error } = await supabase
    .from("medicine_batches")
    .select("medicine_id, batch_no, expiry_date, quantity_on_hand, mrp")
    .eq("store_id", profile.store_id)
    .in("medicine_id", found.rows.map((m) => m.id))
    .gt("quantity_on_hand", 0)
    .order("expiry_date")
    .order("id")
    .returns<{ medicine_id: number; batch_no: string; expiry_date: string; quantity_on_hand: number | string; mrp: number | string | null }[]>();
  if (error) return { error: "Could not fetch batches." };

  return {
    today,
    fuzzy: found.fuzzy,
    medicines: found.rows.map((m) => ({
      id: m.id,
      name: m.name,
      unitLabel: m.unit_label,
      batches: (batches ?? [])
        .filter((b) => b.medicine_id === m.id)
        .slice(0, 8)
        .map((b) => ({
          batchNo: b.batch_no,
          expiryDate: b.expiry_date,
          quantity: Number(b.quantity_on_hand),
          mrp: b.mrp == null ? null : Number(b.mrp),
        })),
    })),
  };
}

/** A customer's last 5 bills. Several customers matching → just the list, so the user can pick one. */
export async function getQuickCustomerBills(rawQuery: string): Promise<CustomerBillsData | { error: string }> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { error: "No store selected." };

  const q = cleanSearch(rawQuery);
  if (!q) return { fuzzy: false, customers: [], bills: [] };

  const supabase = await createClient();
  const found = await findCustomers(supabase, profile.store_id, q);
  if (found.error) return { error: found.error };
  // An exact (case-insensitive) name match wins over partial ones: "Rahul" shouldn't ask about "Rahul Patil".
  const exact = found.rows.filter((c) => c.name.trim().toLowerCase() === q.toLowerCase());
  const matches = exact.length === 1 ? exact : found.rows;
  const customers = matches.map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
  if (customers.length !== 1) return { fuzzy: found.fuzzy, customers, bills: [] };

  const { data, error } = await supabase
    .from("sales")
    .select("id, sale_number, sale_date, total, payment_mode, cash_portion, status")
    .eq("store_id", profile.store_id)
    .eq("customer_id", customers[0].id)
    .order("sale_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(5)
    .returns<{ id: number; sale_number: string; sale_date: string; total: number | string; payment_mode: string; cash_portion: number | string | null; status: string }[]>();
  if (error) return { error: "Could not fetch bills." };

  return {
    fuzzy: found.fuzzy,
    customers,
    bills: (data ?? []).map((s) => ({
      id: s.id,
      number: s.sale_number,
      date: s.sale_date,
      total: Number(s.total),
      mode: paymentModeLabel(s),
      status: s.status,
    })),
  };
}

// Everyone who owes the store, highest first — same output shape as getQuickCustomerBalance
// so ChatToolResult's customer card renders it unchanged.
export async function getQuickCustomerDues() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { customers: [], note: "No store selected." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .eq("store_id", profile.store_id)
    .gt("credit_balance", 0)
    .order("credit_balance", { ascending: false })
    .limit(10);

  if (error) return { error: "Could not fetch customer dues." };
  if (!data?.length) return { customers: [], note: "No customer owes anything right now." };

  return {
    customers: data.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      outstandingBalance: formatCurrency(row.credit_balance),
    })),
  };
}

export async function getQuickInvoiceDetails(identifier?: number | string) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { error: "No store selected." };

  const supabase = await createClient();
  let query = supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      status,
      payment_mode,
      cash_portion,
      round_off,
      total,
      discount_amount,
      amount_paid,
      customers (id, name, phone, credit_balance),
      sale_items (
        id,
        quantity,
        free_quantity,
        mrp,
        unit_price,
        line_total,
        medicines (name, unit_label),
        medicine_batches (batch_no, expiry_date)
      )
    `)
    .eq("store_id", profile.store_id);

  if (typeof identifier === "number") {
    query = query.eq("id", identifier);
  } else if (typeof identifier === "string" && identifier.trim()) {
    const clean = identifier.replace(/[,()%_]/g, "").trim();
    const asNum = parseInt(clean, 10);
    if (!isNaN(asNum) && clean === String(asNum)) {
      query = query.or(`id.eq.${asNum},sale_number.ilike.%${clean}%`);
    } else {
      query = query.ilike("sale_number", `%${clean}%`);
    }
  } else {
    // Latest completed sale
    query = query.order("sale_date", { ascending: false }).limit(1);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return { error: "Could not find invoice." };

  const cust = (data.customers as unknown) as { id: number; name: string; phone: string | null; credit_balance: number | null } | null;
  const items = ((data.sale_items as unknown) as Array<{
    id: number;
    quantity: number;
    free_quantity: number;
    mrp: number;
    unit_price: number;
    line_total: number;
    medicines: { name: string; unit_label: string } | null;
    medicine_batches: { batch_no: string; expiry_date: string } | null;
  }> | null) ?? [];

  return {
    sale: {
      id: data.id,
      invoiceNo: data.sale_number,
      saleDate: data.sale_date,
      status: data.status,
      paymentMethod: paymentModeLabel(data),
      roundOff: Number(data.round_off) !== 0 ? formatCurrency(Number(data.round_off)) : null,
      total: formatCurrency(Number(data.total)),
      rawTotal: Number(data.total),
      amountPaid: formatCurrency(Number(data.amount_paid)),
      discountAmount: Number(data.discount_amount) > 0 ? formatCurrency(Number(data.discount_amount)) : null,
      customerName: cust?.name ?? "Cash Customer",
      customerPhone: cust?.phone ?? null,
      customerCreditBalance: cust?.credit_balance ? formatCurrency(Number(cust.credit_balance)) : null,
      items: items.map((it) => ({
        name: it.medicines?.name ?? "Medicine",
        quantity: `${it.quantity}${it.free_quantity > 0 ? ` + ${it.free_quantity} free` : ""} ${it.medicines?.unit_label ?? ""}`.trim(),
        batchNo: it.medicine_batches?.batch_no ?? "-",
        expiryDate: it.medicine_batches?.expiry_date ? it.medicine_batches.expiry_date.slice(0, 7) : "-",
        unitPrice: formatCurrency(Number(it.unit_price)),
        lineTotal: formatCurrency(Number(it.line_total)),
      })),
    },
  };
}

export async function getQuickSupplierPayables(rawQuery?: string) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { suppliers: [], note: "No store selected." };

  const supabase = await createClient();
  let query = supabase
    .from("suppliers")
    .select("id, name, phone, payable_balance")
    .eq("store_id", profile.store_id)
    .order("payable_balance", { ascending: false });

  if (rawQuery?.trim()) {
    const q = rawQuery.replace(/[,()%_]/g, "").trim();
    query = query.ilike("name", `%${q}%`);
  } else {
    query = query.gt("payable_balance", 0).limit(8);
  }

  const { data, error } = await query;
  if (error) return { error: "Could not fetch supplier payables." };
  if (!data?.length) return { suppliers: [], note: "No supplier payables found." };

  return {
    suppliers: data.map((s) => ({
      id: s.id,
      name: s.name,
      phone: s.phone,
      payableBalance: formatCurrency(Number(s.payable_balance)),
    })),
  };
}

export async function getQuickTopSellingMedicines(limit = 5) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { medicines: [], note: "No store selected." };

  const supabase = await createClient();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("sale_items")
    .select("quantity, line_total, medicines!inner(id, name, unit_label), sales!inner(sale_date, status, store_id)")
    .eq("sales.store_id", profile.store_id)
    .eq("sales.status", "completed")
    .gte("sales.sale_date", thirtyDaysAgo);

  if (error) return { error: "Could not fetch top selling medicines." };
  if (!data?.length) return { medicines: [], note: "No completed sales recorded in the last 30 days." };

  const map = new Map<number, { id: number; name: string; unit_label: string; quantity: number; revenue: number }>();
  for (const row of data) {
    const med = row.medicines as unknown as { id: number; name: string; unit_label: string } | null;
    if (!med) continue;
    const prev = map.get(med.id) ?? { id: med.id, name: med.name, unit_label: med.unit_label, quantity: 0, revenue: 0 };
    prev.quantity += Number(row.quantity || 0);
    prev.revenue += Number(row.line_total || 0);
    map.set(med.id, prev);
  }

  const sorted = Array.from(map.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, limit);

  return {
    medicines: sorted.map((m, idx) => ({
      rank: idx + 1,
      medicineId: m.id,
      name: m.name,
      quantitySold: `${m.quantity} ${m.unit_label}`,
      revenue: formatCurrency(m.revenue),
    })),
  };
}

