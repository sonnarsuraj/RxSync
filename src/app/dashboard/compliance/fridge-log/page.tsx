import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteCompliance } from "@/lib/compliance-access";
import { createClient } from "@/lib/supabase/server";
import { istDayKey } from "@/lib/licence-status";
import { FridgeLogClient, type FridgeReading } from "./fridge-log-client";

export default async function FridgeLogPage() {
  const t = await getTranslations("Compliance");
  const profile = await getCurrentProfile();
  let rows: FridgeReading[] = [];
  let failed = false;
  const todayKey = istDayKey();
  if (profile?.store_id) {
    const supabase = await createClient();
    // 14 IST days back from today's midnight.
    const since = new Date(`${todayKey}T00:00:00+05:30`).getTime() - 13 * 86_400_000;
    const { data, error } = await supabase
      .from("fridge_temperature_log")
      .select("id, recorded_at, temperature_c, location, recorded_by")
      .eq("store_id", profile.store_id)
      .gte("recorded_at", new Date(since).toISOString())
      .order("recorded_at", { ascending: false })
      .limit(1500);
    failed = !!error;
    rows = (data ?? []).map((r) => ({ ...r, temperature_c: Number(r.temperature_c) })) as FridgeReading[];
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("fridgeLog")} description={t("fridgeLogDesc")} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <FridgeLogClient
        rows={rows}
        todayKey={todayKey}
        canWrite={profile ? canWriteCompliance(profile.role) : false}
        defaultBy={profile?.full_name ?? ""}
        storeName={profile?.store?.name ?? ""}
      />
    </div>
  );
}
