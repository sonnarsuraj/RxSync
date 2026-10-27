import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { buildMonthReview, monthWindow, type MonthReview, type ReviewCredit, type ReviewSale } from "@/lib/month-review";

/**
 * Reads what "This month with RxSync" needs: this month's and last month's completed bills (two small columns), this
 * month's udhaar payments (and reversals, which are separate positive rows) and the count of new customers. Throws
 * if a read fails, so the page can leave the card out instead of showing a wrong number.
 */
export async function loadMonthReview(supabase: SupabaseClient, storeId: number, now: Date = new Date()): Promise<MonthReview> {
  const w = monthWindow(now);
  const [sales, credits, customers] = await Promise.all([
    fetchAllRows<ReviewSale>((from, to) =>
      supabase
        .from("sales")
        .select("total, sale_date")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", w.prevStart.toISOString())
        .lte("sale_date", now.toISOString())
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<ReviewCredit>((from, to) =>
      supabase
        .from("customer_credit_transactions")
        .select("amount")
        .eq("store_id", storeId)
        .or("type.eq.payment,and(type.eq.adjustment,reversal_of.not.is.null,amount.gt.0)")
        .gte("created_at", w.start.toISOString())
        .lte("created_at", now.toISOString())
        .order("id")
        .range(from, to),
    ),
    supabase.from("customers").select("id", { count: "exact", head: true }).eq("store_id", storeId).gte("created_at", w.start.toISOString()),
  ]);
  if (sales.error || credits.error || customers.error) throw new Error("month review load failed");
  return buildMonthReview({ now, sales: sales.data, credits: credits.data, newCustomers: customers.count ?? 0 });
}
