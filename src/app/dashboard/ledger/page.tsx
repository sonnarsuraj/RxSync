import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { LedgerClient } from "./client";

export default async function LedgerPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;

  let startDate: Date;
  let endDate: Date;
  let validDays = 7;

  if (fromParam && toParam) {
    startDate = new Date(`${fromParam}T00:00:00.000Z`);
    endDate = new Date(`${toParam}T23:59:59.999Z`);
    const diffMs = endDate.getTime() - startDate.getTime();
    validDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  } else {
    const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 7;
    validDays = isNaN(days) || days <= 0 ? 7 : days;
    endDate = new Date();
    startDate = new Date();
    startDate.setDate(startDate.getDate() - (validDays - 1));
    startDate.setHours(0, 0, 0, 0);
  }

  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let customerLedgerQuery = supabase
    .from("customer_credit_transactions")
    .select("id, type, amount, note, created_at, customer_id, customers(name)")
    .gte("created_at", startDate.toISOString())
    .lte("created_at", endDate.toISOString())
    .order("created_at", { ascending: false });

  let supplierLedgerQuery = supabase
    .from("supplier_payable_transactions")
    .select("id, type, amount, note, created_at, supplier_id, suppliers(name)")
    .gte("created_at", startDate.toISOString())
    .lte("created_at", endDate.toISOString())
    .order("created_at", { ascending: false });

  if (profile?.store_id) {
    customerLedgerQuery = customerLedgerQuery.eq("store_id", profile.store_id);
    supplierLedgerQuery = supplierLedgerQuery.eq("store_id", profile.store_id);
  }

  const [
    { data: customerLedger },
    { data: supplierLedger },
  ] = await Promise.all([
    customerLedgerQuery.returns<
      { id: number; type: string; amount: number; note: string | null; created_at: string; customer_id: number; customers: { name: string } | null }[]
    >(),
    supplierLedgerQuery.returns<
      { id: number; type: string; amount: number; note: string | null; created_at: string; supplier_id: number; suppliers: { name: string } | null }[]
    >(),
  ]);

  const partyLedger = (customerLedger ?? []).map((row) => ({
    id: row.id,
    partyId: row.customer_id,
    partyName: row.customers?.name ?? "Unknown",
    type: row.type,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  }));
  const stockistLedger = (supplierLedger ?? []).map((row) => ({
    id: row.id,
    partyId: row.supplier_id,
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
        fromParam={fromParam}
        toParam={toParam}
      />
    </div>
  );
}
