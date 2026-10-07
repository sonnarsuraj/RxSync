import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * What is still owed on one bill, for the "Scan & pay" QR on the A4 invoice
 * and the thermal receipt (the QR is hidden at zero).
 *
 * Bill level: total, less what was paid at the counter, less any return
 * credited against it. But udhaar payments are recorded against the
 * customer, not a bill, so a credit bill can look unpaid long after the
 * customer cleared it. Cap it at the customer's current outstanding balance:
 * once they owe nothing, a reprinted old bill shows no amount to pay.
 */
export async function billAmountDue(
  supabase: SupabaseClient,
  sale: { id: number; total: number; amount_paid: number; customer_id: number | null },
) {
  const [{ data: returns }, { data: customer }] = await Promise.all([
    supabase.from("sale_returns").select("total_refund").eq("sale_id", sale.id),
    sale.customer_id
      ? supabase.from("customers").select("credit_balance").eq("id", sale.customer_id).maybeSingle<{ credit_balance: number }>()
      : Promise.resolve({ data: null }),
  ]);
  const returned = (returns ?? []).reduce((sum, r) => sum + Number(r.total_refund), 0);
  const billDue = Math.max(0, Number(sale.total) - Number(sale.amount_paid) - returned);
  if (billDue === 0 || !customer) return billDue;
  return Math.min(billDue, Math.max(0, Number(customer.credit_balance)));
}
