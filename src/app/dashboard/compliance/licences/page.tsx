import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteCompliance } from "@/lib/compliance-access";
import { createClient } from "@/lib/supabase/server";
import { LicencesClient, type LicenceRow } from "./licences-client";

export default async function LicencesPage() {
  const t = await getTranslations("Compliance");
  const profile = await getCurrentProfile();
  let rows: LicenceRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("store_licences")
      .select("id, licence_type, number, issued_on, expires_on, notes")
      .eq("store_id", profile.store_id)
      .order("expires_on", { ascending: true });
    failed = !!error;
    rows = (data ?? []) as LicenceRow[];
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("licences")} description={t("licencesDesc")} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <LicencesClient rows={rows} canWrite={profile ? canWriteCompliance(profile.role) : false} />
    </div>
  );
}
