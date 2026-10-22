import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { todayKeyIST } from "@/lib/promises";
import { CustomersPlusNav } from "../customers-plus-nav";
import { HealthServicesClient, type HealthRow } from "./health-services-client";

export default async function HealthServicesPage() {
  const t = await getTranslations("CustomersPlus");
  const profile = await getCurrentProfile();
  const todayKey = todayKeyIST();
  let rows: HealthRow[] = [];
  let customers: { id: number; name: string; phone: string | null }[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const since = new Date(new Date(`${todayKey}T00:00:00+05:30`).getTime() - 29 * 86_400_000).toISOString();
    const [logRes, custRes] = await Promise.all([
      supabase
        .from("health_service_log")
        .select("id, customer_id, customer_name, service_type, reading, charged_amount, recorded_at")
        .eq("store_id", profile.store_id)
        .gte("recorded_at", since)
        .order("recorded_at", { ascending: false })
        .limit(2000),
      fetchAllRows((from, to) =>
        supabase.from("customers").select("id, name, phone").eq("store_id", profile.store_id!).eq("is_active", true).order("name").order("id").range(from, to),
      ),
    ]);
    failed = !!logRes.error;
    rows = (logRes.data ?? []).map((r) => ({ ...r, charged_amount: Number(r.charged_amount) })) as HealthRow[];
    customers = custRes.data;
  }
  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("healthTitle")} description={t("healthDesc")} />
      <CustomersPlusNav />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <HealthServicesClient
        rows={rows}
        customers={customers}
        todayKey={todayKey}
        canDelete={!!profile && ["owner", "pharmacist", "accountant"].includes(profile.role)}
      />
    </div>
  );
}
