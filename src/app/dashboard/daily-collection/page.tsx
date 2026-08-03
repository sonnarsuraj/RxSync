import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { DailyCollectionClient } from "./client";

export default async function DailyCollectionPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;

  let startDate: Date;
  let endDate: Date;
  let validDays = 1;

  if (fromParam && toParam) {
    startDate = new Date(`${fromParam}T00:00:00.000Z`);
    endDate = new Date(`${toParam}T23:59:59.999Z`);
    const diffMs = endDate.getTime() - startDate.getTime();
    validDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  } else {
    const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 1;
    validDays = isNaN(days) || days <= 0 ? 1 : days;
    endDate = new Date();
    startDate = new Date();
    startDate.setDate(startDate.getDate() - (validDays - 1));
    startDate.setHours(0, 0, 0, 0);
  }

  const startDateISO = startDate.toISOString();
  const endDateISO = endDate.toISOString();

  const supabase = await createClient();

  const [{ data: sales }, { data: customerPayments }, { data: supplierPayments }] = await Promise.all([
    supabase
      .from("sales")
      .select("id, sale_number, sale_date, total, payment_mode, customers(name)")
      .eq("status", "completed")
      .gte("sale_date", startDateISO)
      .lte("sale_date", endDateISO)
      .order("sale_date", { ascending: false })
      .returns<
        {
          id: number;
          sale_number: string;
          sale_date: string;
          total: number;
          payment_mode: string;
          customers: { name: string } | null;
        }[]
      >(),
    supabase
      .from("customer_credit_transactions")
      .select("id, amount, note, created_at, customers(name)")
      .eq("type", "payment")
      .gte("created_at", startDateISO)
      .lte("created_at", endDateISO)
      .order("created_at", { ascending: false })
      .returns<
        { id: number; amount: number; note: string | null; created_at: string; customers: { name: string } | null }[]
      >(),
    supabase
      .from("supplier_payable_transactions")
      .select("id, amount, note, created_at, suppliers(name)")
      .eq("type", "payment")
      .gte("created_at", startDateISO)
      .lte("created_at", endDateISO)
      .order("created_at", { ascending: false })
      .returns<
        { id: number; amount: number; note: string | null; created_at: string; suppliers: { name: string } | null }[]
      >(),
  ]);

  let cashTotal = 0;
  let upiTotal = 0;
  let cardTotal = 0;
  let creditSalesTotal = 0;

  const customerActivity: {
    id: string;
    time: string;
    customerName: string;
    kind: "sale" | "payment";
    mode: string | null;
    reference: string;
    amount: number;
  }[] = [];

  for (const sale of sales ?? []) {
    const amount = Number(sale.total);
    if (sale.payment_mode === "cash") cashTotal += amount;
    else if (sale.payment_mode === "upi") upiTotal += amount;
    else if (sale.payment_mode === "card") cardTotal += amount;
    else if (sale.payment_mode === "credit") creditSalesTotal += amount;

    customerActivity.push({
      id: `sale-${sale.id}`,
      time: sale.sale_date,
      customerName: sale.customers?.name ?? "Walk-in",
      kind: "sale",
      mode: sale.payment_mode,
      reference: sale.sale_number,
      amount,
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
      customerName: payment.customers?.name ?? "Unknown",
      kind: "payment",
      mode: null,
      reference: payment.note ?? "Credit payment",
      amount,
    });
  }

  customerActivity.sort((a, b) => (a.time < b.time ? 1 : -1));

  const supplierPaymentRows = (supplierPayments ?? []).map((row) => ({
    id: row.id,
    time: row.created_at,
    supplierName: row.suppliers?.name ?? "Unknown",
    note: row.note,
    amount: Math.abs(Number(row.amount)),
  }));
  const supplierPaidTotal = supplierPaymentRows.reduce((sum, row) => sum + row.amount, 0);

  const totalCollected = cashTotal + upiTotal + cardTotal + creditCollectedTotal;
  const netCashFlow = totalCollected - supplierPaidTotal;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title="Daily Collection" description="What was collected from customers today and what was paid out to suppliers" />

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
          totalCollected,
          supplierPaidTotal,
          netCashFlow,
        }}
        customerActivity={customerActivity}
        supplierPayments={supplierPaymentRows}
      />
    </div>
  );
}
