"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { getStartOfTodayIST } from "@/lib/date-utils";
import { paymentModeLabel } from "@/lib/payment-split";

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

export async function getQuickMedicineStock(rawQuery: string) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return { medicines: [], note: "No store selected." };

  // `_` stripped alongside `,()%` — ILIKE treats it as a single-char wildcard too.
  const q = rawQuery.replace(/[,()%_]/g, "").trim();
  if (!q) return { medicines: [], note: "No usable search text." };

  const supabase = await createClient();
  const { data: medicines, error: medicineError } = await supabase
    .from("medicines")
    .select("id, name, unit_label")
    .eq("store_id", profile.store_id)
    .eq("is_active", true)
    .ilike("name", `%${q}%`)
    .limit(5);

  if (medicineError) return { error: "Could not search medicines." };
  if (!medicines?.length) return { medicines: [], note: "No matching medicine found." };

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

  // `_` stripped alongside `,()%` — ILIKE treats it as a single-char wildcard too.
  const q = rawQuery.replace(/[,()%_]/g, "").trim();
  if (!q) return { customers: [], note: "No usable search text." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .eq("store_id", profile.store_id)
    .or(`name.ilike.%${q}%,phone.ilike.%${q}%`)
    .limit(5);

  if (error) return { error: "Could not search customers." };
  if (!data?.length) return { customers: [], note: "No matching customer found." };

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

