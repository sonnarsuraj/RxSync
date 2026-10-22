import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { computeAgeing, type LedgerRow } from "@/lib/ageing";
import { OutstandingClient } from "./client";

export default async function OutstandingPage() {
  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const customersQuery = fetchAllRows((from, to) => {
    let q = supabase
      .from("customers")
      .select("id, name, phone, credit_balance")
      .gt("credit_balance", 0)
      .order("credit_balance", { ascending: false })
      .order("id");
    if (profile?.store_id) q = q.eq("store_id", profile.store_id);
    return q.range(from, to);
  });

  let suppliersQuery = supabase
    .from("suppliers")
    .select("id, name, phone, payable_balance")
    .gt("payable_balance", 0)
    .order("payable_balance", { ascending: false });

  if (profile?.store_id) {
    suppliersQuery = suppliersQuery.eq("store_id", profile.store_id);
  }

  const [
    { data: outstandingCustomers },
    { data: outstandingSuppliers },
  ] = await Promise.all([
    customersQuery,
    suppliersQuery,
  ]);

  // Ageing: how old is the oldest still-unpaid part of each balance (payments applied oldest-first). Only customers
  // who owe something need their ledger read; fetched in id chunks so the URL stays short and each chunk pages past
  // PostgREST's 1000-row cap.
  const debtors = outstandingCustomers ?? [];
  const ledgerByCustomer = new Map<number, LedgerRow[]>();
  if (profile?.store_id && debtors.length > 0) {
    const CHUNK = 100;
    const chunks: number[][] = [];
    for (let i = 0; i < debtors.length; i += CHUNK) chunks.push(debtors.slice(i, i + CHUNK).map((c) => c.id));
    const results = await Promise.all(
      chunks.map((ids) =>
        fetchAllRows((from, to) =>
          supabase
            .from("customer_credit_transactions")
            .select("id, customer_id, amount, created_at, is_opening")
            .eq("store_id", profile.store_id as number)
            .in("customer_id", ids)
            .order("id")
            .range(from, to),
        ),
      ),
    );
    for (const res of results) {
      for (const row of res.data as (LedgerRow & { customer_id: number })[]) {
        const list = ledgerByCustomer.get(row.customer_id) ?? [];
        list.push(row);
        ledgerByCustomer.set(row.customer_id, list);
      }
    }
  }
  const now = new Date();
  const customersWithAgeing = debtors.map((c) => {
    const rows = ledgerByCustomer.get(c.id);
    const a = rows && rows.length > 0 ? computeAgeing(rows, now) : null;
    return {
      ...c,
      ageDays: a?.days ?? null,
      ageBucket: a?.bucket ?? null,
      oldestDate: a?.oldestDate ?? null,
      ageIsOpening: a?.oldestIsOpening ?? false,
    };
  });

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title="Outstanding" description="Track receivables from customers and payables to stockists" />

      <OutstandingClient
        outstandingCustomers={customersWithAgeing}
        outstandingSuppliers={outstandingSuppliers ?? []}
      />
    </div>
  );
}
