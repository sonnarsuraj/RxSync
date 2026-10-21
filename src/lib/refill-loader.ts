import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isoDaysAgo, type SaleLine } from "@/lib/refill";

// Six months of bills is enough to see a monthly or bi-monthly rhythm; older history just adds weight.
export const REFILL_LOOKBACK_DAYS = 180;
// PostgREST returns at most 1000 rows a request, so read in pages. Newest first with a hard stop, so a very busy
// store loses its OLDEST lines (a cycle needs two purchases) and never the latest purchase date.
const PAGE = 1000;
export const REFILL_MAX_PAGES = 25;

type Row = {
  medicine_id: number;
  medicines: { name: string } | null;
  sales: {
    sale_date: string;
    customer_id: number;
    customers: { id: number; name: string; phone: string | null } | null;
  } | null;
};

/**
 * The bill lines the refill list is built from: completed bills that had a customer picked, newest first.
 * Shared by the Refills page and the dashboard's "refills due" strip so both always count the same customers.
 * `failed` is true when the bills could not be read, so callers can say so instead of showing a calm "none due".
 */
export async function loadRefillLines(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storeId: number,
  maxPages: number = REFILL_MAX_PAGES,
): Promise<{ lines: SaleLine[]; failed: boolean }> {
  const lines: SaleLine[] = [];
  const cutoff = isoDaysAgo(REFILL_LOOKBACK_DAYS);
  for (let page = 0; page < maxPages; page++) {
    const { data, error } = await supabase
      .from("sale_items")
      .select(
        "medicine_id, medicines(name), sales!inner(sale_date, customer_id, status, store_id, customers!inner(id, name, phone))",
      )
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", cutoff)
      .not("sales.customer_id", "is", null)
      .order("id", { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1)
      .returns<Row[]>();
    if (error) return { lines, failed: true };
    const rows = data ?? [];
    for (const row of rows) {
      if (!row.sales?.customers || !row.medicines) continue;
      lines.push({
        customerId: row.sales.customers.id,
        customerName: row.sales.customers.name,
        phone: row.sales.customers.phone,
        medicineId: row.medicine_id,
        medicineName: row.medicines.name,
        saleDate: row.sales.sale_date,
      });
    }
    if (rows.length < PAGE) break;
  }
  return { lines, failed: false };
}

/**
 * `loadRefillLines` memoised for one request. The dashboard renders a phone/tablet view and a desktop view side by
 * side (CSS decides which shows), and both want the same refill lines, so this makes the second ask free instead of
 * paging through the bills twice.
 */
export const loadRefillLinesCached = cache(async (storeId: number, maxPages: number) => {
  const supabase = await createClient();
  return loadRefillLines(supabase, storeId, maxPages);
});
