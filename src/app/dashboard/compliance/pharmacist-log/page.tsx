import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteCompliance } from "@/lib/compliance-access";
import { createClient } from "@/lib/supabase/server";
import { PharmacistLogClient, type DutyRow } from "./pharmacist-log-client";

export default async function PharmacistLogPage() {
  const t = await getTranslations("Compliance");
  const profile = await getCurrentProfile();
  let rows: DutyRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("pharmacist_duty_log")
      .select("id, pharmacist_name, registration_no, started_at, ended_at")
      .eq("store_id", profile.store_id)
      .order("started_at", { ascending: false })
      .limit(500);
    failed = !!error;
    rows = (data ?? []) as DutyRow[];
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("pharmacistLog")} description={t("pharmacistLogDesc")} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <PharmacistLogClient
        rows={rows}
        canWrite={profile ? canWriteCompliance(profile.role) : false}
        defaultName={profile?.role === "pharmacist" ? profile.full_name : ""}
        storeName={profile?.store?.name ?? ""}
      />
    </div>
  );
}
