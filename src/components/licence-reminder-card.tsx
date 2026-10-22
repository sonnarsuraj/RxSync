import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileBadge2 } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { expiringLicences, LICENCE_WARN_DAYS } from "@/lib/licence-status";
import { formatDate } from "@/lib/utils";

/**
 * Server component for the dashboard: lists store licences that are expired or expire within 60 days.
 * Renders nothing when everything is comfortably valid (or no licence has been entered).
 *   <LicenceReminderCard />
 */
export async function LicenceReminderCard() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("store_licences")
    .select("id, licence_type, number, expires_on")
    .eq("store_id", profile.store_id)
    // Server component: runs once per request, so reading the clock here is correct.
    // eslint-disable-next-line react-hooks/purity
    .lte("expires_on", new Date(Date.now() + (LICENCE_WARN_DAYS + 2) * 86_400_000).toISOString().slice(0, 10))
    .order("expires_on", { ascending: true })
    .limit(20);
  const due = expiringLicences(data ?? []);
  if (due.length === 0) return null;

  const t = await getTranslations("Compliance");
  return (
    <section className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-400/30 dark:bg-amber-400/10" aria-label={t("licenceReminderTitle")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
          <FileBadge2 className="h-4 w-4 shrink-0" aria-hidden />
          {t("licenceReminderTitle")}
        </h2>
        <Link href="/dashboard/compliance/licences" className="whitespace-nowrap text-xs font-medium text-amber-900 underline underline-offset-2 dark:text-amber-200">
          {t("viewAll")}
        </Link>
      </div>
      <ul className="mt-2 flex flex-col gap-1.5">
        {due.map((l) => (
          <li key={l.id} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-amber-950 dark:text-amber-100">
              {l.licence_type} <span className="text-xs opacity-70">· {l.number}</span>
            </span>
            <span className={"shrink-0 text-xs font-medium tabular-nums " + (l.status === "expired" ? "text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-300")}>
              {l.status === "expired" ? t("licenceExpired", { days: Math.abs(l.daysLeft) }) : l.daysLeft === 0 ? t("licenceExpiresToday") : t("licenceExpiringIn", { days: l.daysLeft })} · {formatDate(l.expires_on)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
