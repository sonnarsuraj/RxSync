import { getTranslations } from "next-intl/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { canWriteAccounts } from "@/lib/accounts-access";
import { todayKey } from "@/lib/cheques";
import { ChequesClient, type ChequeRow } from "./client";

export default async function ChequesPage() {
  const t = await getTranslations("Accounts");
  const profile = await getCurrentProfile();
  let rows: ChequeRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("post_dated_cheques")
        .select("id, direction, party_type, party_id, party_name, cheque_no, bank, amount, cheque_date, status, notes")
        .eq("store_id", profile.store_id as number)
        .order("cheque_date", { ascending: true })
        .order("id")
        .range(from, to),
    );
    failed = !!error;
    rows = (data ?? []) as ChequeRow[];
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("cheques")} description={t("chequesDesc")} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <ChequesClient rows={rows} today={todayKey()} canWrite={profile ? canWriteAccounts(profile.role) : false} />
    </div>
  );
}
