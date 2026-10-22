import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteCompliance } from "@/lib/compliance-access";
import { periodRange } from "@/lib/compliance";
import { createClient } from "@/lib/supabase/server";
import { PeriodPicker } from "../compliance-ui";
import { DisposalClient, type DisposalRow } from "./disposal-client";

export default async function DisposalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("Compliance");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const period = periodRange(sp, 90);
  let rows: DisposalRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("disposal_register")
      .select("id, disposed_on, medicine_name, batch_no, quantity, reason, method, witness, notes")
      .eq("store_id", profile.store_id)
      .gte("disposed_on", period.fromKey)
      .lte("disposed_on", period.toKey)
      .order("disposed_on", { ascending: false })
      .order("id", { ascending: false })
      .limit(1000);
    failed = !!error;
    rows = (data ?? []).map((r) => ({ ...r, quantity: Number(r.quantity) })) as DisposalRow[];
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("disposal")} description={t("disposalDesc")} />
      <PeriodPicker fromKey={period.fromKey} toKey={period.toKey} days={period.days} custom={period.custom} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <DisposalClient rows={rows} canWrite={profile ? canWriteCompliance(profile.role) : false} storeName={profile?.store?.name ?? ""} fromKey={period.fromKey} toKey={period.toKey} todayKey={period.todayKey} />
    </div>
  );
}
