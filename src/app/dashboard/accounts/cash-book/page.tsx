import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { canWriteAccounts } from "@/lib/accounts-access";
import { loadDayFigures } from "@/lib/accounts-data";
import { isDayKey, suggestedOpeningFloat, todayIST, type HistoryRow } from "@/lib/cash-book";
import { CashBookClient, type SavedDayRow } from "./client";

export default async function CashBookPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const t = await getTranslations("Accounts");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const today = todayIST();
  const day = isDayKey(sp.day) && sp.day <= today ? sp.day : today;
  if (!profile?.store_id) return <PageIntro title={t("cashBook")} description={t("loadFailed")} />;

  const supabase = await createClient();
  const [{ figures, error }, savedRes, historyRes] = await Promise.all([
    loadDayFigures(supabase, profile.store_id, day),
    supabase.from("cash_book_days").select("day, opening_float, expected_cash, counted_cash, variance, denominations, notes, locked_at").eq("store_id", profile.store_id).eq("day", day).maybeSingle(),
    supabase.from("cash_book_days").select("day, opening_float, expected_cash, counted_cash, variance, locked_at").eq("store_id", profile.store_id).order("day", { ascending: false }).limit(60),
  ]);
  const history = (historyRes.data ?? []) as HistoryRow[];
  const suggested = suggestedOpeningFloat(history, day);

  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("cashBook")} description={t("cashBookDesc")} />
      {error || savedRes.error || historyRes.error ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p>
      ) : null}
      <CashBookClient
        key={day}
        day={day}
        today={today}
        storeName={profile.store?.name ?? ""}
        figures={figures}
        saved={(savedRes.data as SavedDayRow | null) ?? null}
        suggestedFloat={suggested}
        history={history.slice(0, 30)}
        canWrite={canWriteAccounts(profile.role)}
        isOwner={profile.role === "owner"}
      />
    </div>
  );
}
