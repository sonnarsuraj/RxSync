import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { dayBoundsIST, dayFigures, type CashExpense, type CashPayment, type CashReturn, type DayFigures } from "@/lib/cash-book";
import type { PaidSale } from "@/lib/payment-split";

/** Reads one Indian calendar day's cash movements with the same filters as the Daily Collection page. */
export async function loadDayFigures(supabase: SupabaseClient, storeId: number, day: string): Promise<{ figures: DayFigures; error: string | null }> {
  const { start, end } = dayBoundsIST(day);
  const [sales, returns, expenses, payments, supplierPaid, purchasePaid] = await Promise.all([
    fetchAllRows<PaidSale>((from, to) =>
      supabase.from("sales").select("total, amount_paid, payment_mode, cash_portion").eq("store_id", storeId).eq("status", "completed").gte("sale_date", start).lt("sale_date", end).order("id").range(from, to),
    ),
    fetchAllRows<CashReturn>((from, to) =>
      supabase.from("sale_returns").select("total_refund, sales!inner(customer_id, status)").eq("store_id", storeId).gte("return_date", start).lt("return_date", end).order("id").range(from, to) as unknown as PromiseLike<{ data: CashReturn[] | null; error: { message: string } | null }>,
    ),
    fetchAllRows<CashExpense>((from, to) =>
      supabase.from("expenses").select("amount, payment_mode").eq("store_id", storeId).gte("expense_date", start).lt("expense_date", end).order("id").range(from, to),
    ),
    fetchAllRows<CashPayment>((from, to) =>
      supabase.from("customer_credit_transactions").select("amount").eq("store_id", storeId).or("type.eq.payment,and(type.eq.adjustment,reversal_of.not.is.null,amount.gt.0)").gte("created_at", start).lt("created_at", end).order("id").range(from, to),
    ),
    // Cash paid to suppliers. Tolerates the column not existing yet (migration not applied): then nothing is deducted.
    fetchAllRows<{ amount: number | string }>((from, to) =>
      supabase.from("supplier_payable_transactions").select("amount").eq("store_id", storeId).or("type.eq.payment,and(type.eq.adjustment,reversal_of.not.is.null)").eq("payment_mode", "cash").gte("created_at", start).lt("created_at", end).order("id").range(from, to),
    ),
    // Cash paid on purchases that day (purchase_date is an Indian calendar date). Tolerates the column not existing yet.
    fetchAllRows<{ amount_paid: number | string }>((from, to) =>
      supabase.from("purchases").select("amount_paid").eq("store_id", storeId).eq("payment_mode", "cash").eq("purchase_date", day).order("id").range(from, to),
    ),
  ]);
  const error = sales.error ?? returns.error ?? expenses.error ?? payments.error;
  // Payments are stored negative and reversals positive, so the net cash out is minus the sum.
  const supplierCash = supplierPaid.error ? [] : [{ amount: -supplierPaid.data.reduce((t, p) => t + Number(p.amount), 0), payment_mode: "cash" }];
  return { figures: dayFigures({ sales: sales.data, returns: returns.data, expenses: [...expenses.data, ...supplierCash, ...(purchasePaid.error ? [] : [{ amount: purchasePaid.data.reduce((t, p) => t + Number(p.amount_paid), 0), payment_mode: "cash" }])], udhaarPayments: payments.data }), error };
}
