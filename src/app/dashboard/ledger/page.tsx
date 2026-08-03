import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { LedgerClient } from "./client";

export default async function LedgerPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 7;
  const validDays = isNaN(days) || days <= 0 ? 7 : days;

  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (validDays - 1));
  startDate.setHours(0, 0, 0, 0);

  const [
    { data: customerLedger },
    { data: supplierLedger },
  ] = await Promise.all([
    supabase
      .from("customer_credit_transactions")
      .select("id, type, amount, note, created_at, customers(name)")
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: false })
      .returns<
        { id: number; type: string; amount: number; note: string | null; created_at: string; customers: { name: string } | null }[]
      >(),
    supabase
      .from("supplier_payable_transactions")
      .select("id, type, amount, note, created_at, suppliers(name)")
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: false })
      .returns<
        { id: number; type: string; amount: number; note: string | null; created_at: string; suppliers: { name: string } | null }[]
      >(),
  ]);

  const partyLedger = (customerLedger ?? []).map((row) => ({
    id: row.id,
    partyName: row.customers?.name ?? "Unknown",
    type: row.type,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  }));
  const stockistLedger = (supplierLedger ?? []).map((row) => ({
    id: row.id,
    partyName: row.suppliers?.name ?? "Unknown",
    type: row.type,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  }));

  const partyPayments = partyLedger.filter((row) => row.type === "payment");
  const stockistPayments = stockistLedger.filter((row) => row.type === "payment");

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title="Ledger" description="Consolidated financial transactions across customers and stockists" />

      <LedgerClient
        days={validDays}
        partyLedger={partyLedger}
        stockistLedger={stockistLedger}
        partyPayments={partyPayments}
        stockistPayments={stockistPayments}
      />
    </div>
  );
}
