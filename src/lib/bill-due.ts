import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

const round2 = (n: number) => Math.round(n * 100) / 100;

export type BillDueSummary = {
  /** Still owed on THIS bill (0 when settled). Drives the QR amount and "BALANCE DUE". */
  due: number;
  /**
   * The customer's whole udhaar as of now (customers.credit_balance, never below 0),
   * or null for a walk-in bill. Includes `due`, and any bill made after this one.
   */
  outstanding: number | null;
  /** outstanding − due: the customer's other bills + opening balance (0 when under ₹1). */
  otherBillsDue: number;
};

/**
 * What is owed on one bill and by its customer, for the A4 invoice and the
 * thermal receipt.
 *
 * Bill level: total, less what was paid at the counter, less any return
 * credited against it. But udhaar payments are recorded against the
 * customer, not a bill, so a credit bill can look unpaid long after the
 * customer cleared it. Cap it at the customer's current outstanding balance:
 * once they owe nothing, a reprinted old bill shows no amount to pay.
 */
export async function billDueSummary(
  supabase: SupabaseClient,
  sale: { id: number; total: number; amount_paid: number; customer_id: number | null },
): Promise<BillDueSummary> {
  const [{ data: returns }, { data: customer }] = await Promise.all([
    supabase.from("sale_returns").select("total_refund").eq("sale_id", sale.id),
    sale.customer_id
      ? supabase.from("customers").select("credit_balance").eq("id", sale.customer_id).maybeSingle<{ credit_balance: number }>()
      : Promise.resolve({ data: null }),
  ]);
  const returned = (returns ?? []).reduce((sum, r) => sum + Number(r.total_refund), 0);
  const billDue = round2(Math.max(0, Number(sale.total) - Number(sale.amount_paid) - returned));
  if (!customer) return { due: billDue, outstanding: null, otherBillsDue: 0 };
  // An advance (negative balance) is not money owed: treat as 0 here.
  const outstanding = round2(Math.max(0, Number(customer.credit_balance)));
  const due = Math.min(billDue, outstanding);
  // Paise left over from rounding (bill round-off vs ledger) is not a real due: don't print "Other dues 0.01".
  const other = round2(Math.max(0, outstanding - due));
  return { due, outstanding, otherBillsDue: other < 1 ? 0 : other };
}

/** Today's date in India (dd/mm/yy), for "as on" next to a live balance. Server clocks run in UTC. */
export function todayInIndia() {
  return new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "2-digit" });
}
