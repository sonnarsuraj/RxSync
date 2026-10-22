import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { groupPromises, sumPromised, todayKeyIST, type PromiseStatus } from "@/lib/promises";
import { CustomersPlusNav } from "../customers-plus-nav";
import { PromisesClient, type PromiseRow } from "./promises-client";

export default async function PromisesPage() {
  const t = await getTranslations("CustomersPlus");
  const profile = await getCurrentProfile();
  const store = await getCurrentStore();
  const today = todayKeyIST();
  let rows: PromiseRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("customer_promises")
      .select("id, customer_id, promised_amount, promised_on, status, note, customers(name, phone, credit_balance)")
      .eq("store_id", profile.store_id)
      .eq("status", "pending")
      .order("promised_on")
      .limit(1000);
    failed = !!error;
    rows = (data ?? []).map((r) => {
      const c = r.customers as unknown as { name: string; phone: string | null; credit_balance: number } | null;
      return {
        id: r.id,
        customer_id: r.customer_id,
        promised_amount: Number(r.promised_amount),
        promised_on: r.promised_on as string,
        status: r.status as PromiseStatus,
        note: r.note as string | null,
        name: c?.name ?? "",
        phone: c?.phone ?? null,
        balance: Number(c?.credit_balance ?? 0),
      };
    });
  }
  const groups = groupPromises(rows, today);
  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("promisesTitle")} description={t("promisesDesc")} />
      <CustomersPlusNav />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <PromisesClient
        groups={groups}
        totals={{ overdue: sumPromised(groups.overdue), today: sumPromised(groups.today), upcoming: sumPromised(groups.upcoming) }}
        storeName={store?.name ?? "RxSync Pharmacy"}
      />
    </div>
  );
}
