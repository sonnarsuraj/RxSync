import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { resolveDateRange } from "@/lib/utils";
import { DailyCollectionClient } from "./client";
import { collectedByMode, paymentModeLabel } from "@/lib/payment-split";

export default async function DailyCollectionPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;
  const { startDate, endDate, validDays } = resolveDateRange(searchParams, 1);

  const startDateISO = startDate.toISOString();
  const endDateISO = endDate.toISOString();

  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let salesQuery = supabase
    .from("sales")
    .select("id, sale_number, sale_date, total, amount_paid, payment_mode, cash_portion, customer_id, customers(name, phone)")
    .eq("status", "completed")
    .gte("sale_date", startDateISO)
    .lte("sale_date", endDateISO)
    .order("sale_date", { ascending: false });

  let customerPaymentsQuery = supabase
    .from("customer_credit_transactions")
    .select("id, amount, note, created_at, customer_id, customers(name, phone)")
    .eq("type", "payment")
    .gte("created_at", startDateISO)
    .lte("created_at", endDateISO)
    .order("created_at", { ascending: false });

  let supplierPaymentsQuery = supabase
    .from("supplier_payable_transactions")
    .select("id, amount, note, created_at, supplier_id, suppliers(name, phone)")
    .eq("type", "payment")
    .gte("created_at", startDateISO)
    .lte("created_at", endDateISO)
    .order("created_at", { ascending: false });

  // Returns made in the period. A walk-in bill's refund is cash handed back
  // over the counter (create_sale_return posts no ledger row for it); a
  // customer bill's return credits their Udhaar instead, so it never leaves
  // the drawer.
  let returnsQuery = supabase
    .from("sale_returns")
    .select("id, total_refund, return_date, sales!inner(customer_id, status)")
    .gte("return_date", startDateISO)
    .lte("return_date", endDateISO);

  let expensesQuery = supabase
    .from("expenses")
    .select("id, title, category, amount, payment_mode, expense_date, note")
    .gte("expense_date", startDateISO)
    .lte("expense_date", endDateISO)
    .order("expense_date", { ascending: false });

  if (profile?.store_id) {
    salesQuery = salesQuery.eq("store_id", profile.store_id);
    customerPaymentsQuery = customerPaymentsQuery.eq("store_id", profile.store_id);
    supplierPaymentsQuery = supplierPaymentsQuery.eq("store_id", profile.store_id);
    expensesQuery = expensesQuery.eq("store_id", profile.store_id);
    returnsQuery = returnsQuery.eq("store_id", profile.store_id);
  }

  const [{ data: sales }, { data: customerPayments }, { data: supplierPayments }, { data: expenses }, { data: saleReturns }] = await Promise.all([
    salesQuery.returns<
      {
        id: number;
        sale_number: string;
        sale_date: string;
        total: number;
        amount_paid: number;
        payment_mode: string;
        cash_portion: number | null;
        customer_id: number | null;
        customers: { name: string; phone: string | null } | null;
      }[]
    >(),
    customerPaymentsQuery.returns<
      { id: number; amount: number; note: string | null; created_at: string; customer_id: number; customers: { name: string; phone: string | null } | null }[]
    >(),
    supplierPaymentsQuery.returns<
      { id: number; amount: number; note: string | null; created_at: string; supplier_id: number; suppliers: { name: string; phone: string | null } | null }[]
    >(),
    expensesQuery.returns<
      { id: number; title: string; category: string; amount: number; payment_mode: string; expense_date: string; note: string | null }[]
    >(),
    returnsQuery.returns<
      { id: number; total_refund: number; return_date: string; sales: { customer_id: number | null; status: string } | null }[]
    >(),
  ]);

  let cashTotal = 0;
  let upiTotal = 0;
  let cardTotal = 0;
  let creditSalesTotal = 0;

  const customerActivity: {
    id: string;
    time: string;
    customerId: number | null;
    customerName: string;
    customerPhone: string | null;
    kind: "sale" | "payment";
    mode: string | null;
    reference: string;
    saleId: number | null;
    amount: number;
    total: number | null;
    amountPaid: number | null;
  }[] = [];

  for (const sale of sales ?? []) {
    const amount = Number(sale.total);
    // What was actually collected at the counter (capped at the bill — a
    // stray amount_paid above the total is never money received), and the
    // unpaid rest is Udhaar. Counting the full total under the bill's mode
    // overstated cash/UPI/card on every part-paid bill.
    // Cash, UPI, card and the unpaid rest (udhaar) — one rule shared with the dashboard (lib/payment-split.ts):
    // cash includes the part paid up-front on an Udhaar bill and the cash part of a split cash+UPI bill.
    const part = collectedByMode(sale);
    cashTotal += part.cash;
    upiTotal += part.upi;
    cardTotal += part.card;
    creditSalesTotal += part.credit;

    customerActivity.push({
      id: `sale-${sale.id}`,
      time: sale.sale_date,
      customerId: sale.customer_id,
      customerName: sale.customers?.name ?? "Walk-in",
      customerPhone: sale.customers?.phone ?? null,
      kind: "sale",
      mode: paymentModeLabel(sale),
      reference: sale.sale_number,
      saleId: sale.id,
      amount,
      total: Number(sale.total),
      amountPaid: Number(sale.amount_paid),
    });
  }

  let creditCollectedTotal = 0;
  for (const payment of customerPayments ?? []) {
    // Payments are stored as a negative delta against credit_balance (see
    // customers.ts's recordCustomerPayment) — take the magnitude for display.
    const amount = Math.abs(Number(payment.amount));
    creditCollectedTotal += amount;
    customerActivity.push({
      id: `credit-${payment.id}`,
      time: payment.created_at,
      customerId: payment.customer_id,
      customerName: payment.customers?.name ?? "Unknown",
      customerPhone: payment.customers?.phone ?? null,
      kind: "payment",
      mode: null,
      reference: payment.note ?? "Credit payment",
      saleId: null,
      amount,
      total: null,
      amountPaid: null,
    });
  }

  customerActivity.sort((a, b) => (a.time < b.time ? 1 : -1));

  const supplierPaymentRows = (supplierPayments ?? []).map((row) => ({
    id: row.id,
    time: row.created_at,
    supplierId: row.supplier_id,
    supplierName: row.suppliers?.name ?? "Unknown",
    supplierPhone: row.suppliers?.phone ?? null,
    note: row.note,
    amount: Math.abs(Number(row.amount)),
  }));
  const supplierPaidTotal = supplierPaymentRows.reduce((sum, row) => sum + row.amount, 0);

  const expenseRows = (expenses ?? []).map((row) => ({
    id: row.id,
    time: row.expense_date,
    title: row.title,
    category: row.category,
    paymentMode: row.payment_mode,
    note: row.note,
    amount: Number(row.amount),
  }));
  const expensesTotal = expenseRows.reduce((sum, row) => sum + row.amount, 0);
  const cashExpensesTotal = expenseRows
    .filter((r) => r.paymentMode === "cash")
    .reduce((sum, row) => sum + row.amount, 0);

  const cashRefundsTotal = (saleReturns ?? [])
    .filter((r) => r.sales && r.sales.customer_id === null && r.sales.status !== "cancelled")
    .reduce((sum, r) => sum + Number(r.total_refund), 0);

  const totalCollected = cashTotal + upiTotal + cardTotal + creditCollectedTotal - cashRefundsTotal;
  const netCashFlow = totalCollected - supplierPaidTotal - expensesTotal;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title="Daily Collection" description="What was collected from customers today and what was paid out to suppliers and expenses" />

      <DailyCollectionClient
        days={validDays}
        fromParam={fromParam}
        toParam={toParam}
        summary={{
          cashTotal,
          upiTotal,
          cardTotal,
          creditSalesTotal,
          creditCollectedTotal,
          cashRefundsTotal,
          totalCollected,
          supplierPaidTotal,
          expensesTotal,
          cashExpensesTotal,
          netCashFlow,
        }}
        customerActivity={customerActivity}
        supplierPayments={supplierPaymentRows}
        expenses={expenseRows}
      />
    </div>
  );
}
