import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { todayKeyIST } from "@/lib/promises";
import { CustomersPlusNav } from "../customers-plus-nav";
import { FeedbackClient, type Visitor } from "./feedback-client";

export default async function FeedbackPage() {
  const t = await getTranslations("CustomersPlus");
  const profile = await getCurrentProfile();
  const store = await getCurrentStore();
  const todayKey = todayKeyIST();
  let visitors: Visitor[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const since = new Date(new Date(`${todayKey}T00:00:00+05:30`).getTime() - 6 * 86_400_000).toISOString();
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("sales")
        .select("id, customer_id, sale_date, customers(name, phone)")
        .eq("store_id", profile.store_id!)
        .not("customer_id", "is", null)
        .neq("status", "cancelled")
        .gte("sale_date", since)
        .order("sale_date", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    );
    failed = !!error;
    const byCustomer = new Map<number, Visitor>();
    for (const s of data) {
      const c = s.customers as unknown as { name: string; phone: string | null } | null;
      if (!c?.phone || !s.customer_id) continue;
      const cur = byCustomer.get(s.customer_id);
      if (cur) cur.bills += 1;
      else byCustomer.set(s.customer_id, { id: s.customer_id, name: c.name, phone: c.phone, lastVisit: s.sale_date as string, bills: 1 });
    }
    visitors = [...byCustomer.values()];
  }
  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("feedbackTitle")} description={t("feedbackDesc")} />
      <CustomersPlusNav />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <FeedbackClient visitors={visitors} todayKey={todayKey} storeName={store?.name ?? "RxSync Pharmacy"} />
    </div>
  );
}
