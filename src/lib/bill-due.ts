import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * What is still owed on one bill: total, less what was paid at the counter,
 * less any return already credited against it. Drives the "Scan & pay" QR
 * amount on the A4 invoice and the thermal receipt (and hides it at zero).
 */
export async function billAmountDue(supabase: SupabaseClient, sale: { id: number; total: number; amount_paid: number }) {
  const { data } = await supabase.from("sale_returns").select("total_refund").eq("sale_id", sale.id);
  const returned = (data ?? []).reduce((sum, r) => sum + Number(r.total_refund), 0);
  return Math.max(0, Number(sale.total) - Number(sale.amount_paid) - returned);
}
