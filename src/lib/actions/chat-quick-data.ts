"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { getStartOfTodayIST } from "@/lib/date-utils";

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
    .select("name, phone, credit_balance")
    .eq("store_id", profile.store_id)
    .or(`name.ilike.%${q}%,phone.ilike.%${q}%`)
    .limit(5);

  if (error) return { error: "Could not search customers." };
  if (!data?.length) return { customers: [], note: "No matching customer found." };

  return {
    customers: data.map((row) => ({
      name: row.name,
      phone: row.phone,
      outstandingBalance: formatCurrency(row.credit_balance),
    })),
  };
}
