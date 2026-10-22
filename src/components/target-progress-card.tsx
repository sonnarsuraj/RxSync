import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { loadTargetProgress, type MonthlyTarget } from "@/lib/owner-data";
import { formatCurrency, cn } from "@/lib/utils";

/** Pace line + bar for a loaded target. Shared by the dashboard card and the digest page. */
export async function TargetProgressBody({ data }: { data: NonNullable<MonthlyTarget> }) {
  const t = await getTranslations("Digest");
  const p = data.progress;
  const reached = p.achieved >= p.target;
  const barPct = Math.min(100, p.pct);
  const markerPct = p.monthOver ? 100 : Math.min(100, (p.elapsedDays / p.daysInMonth) * 100);
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xl font-bold tabular-nums">{formatCurrency(p.achieved)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{t("target.ofTarget", { percent: p.pct, target: formatCurrency(p.target) })}</p>
      </div>
      <div className="relative h-2 rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(barPct)}>
        <div className={cn("h-full rounded-full", p.onTrack ? "bg-primary" : "bg-amber-500")} style={{ width: `${barPct}%` }} />
        <div className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground/60" style={{ left: `${markerPct}%` }} aria-hidden />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {reached ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">{t("target.reached")}</span>
        ) : p.onTrack ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
            {p.paceDiff > 0 ? t("target.ahead", { amount: formatCurrency(p.paceDiff) }) : t("target.onTrack")}
          </span>
        ) : (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
            {t("target.behind", { amount: formatCurrency(Math.abs(p.paceDiff)) })}
          </span>
        )}
        <span className="text-muted-foreground tabular-nums">{t("target.dayOf", { day: p.elapsedDays, total: p.daysInMonth })}</span>
      </p>
      <div className="grid gap-1 text-xs text-muted-foreground">
        <p className="flex justify-between gap-2">
          <span>{t("target.projected")}</span>
          <span className="font-medium tabular-nums text-foreground">{formatCurrency(p.projected)}</span>
        </p>
        {p.dailyNeeded !== null ? <p className="tabular-nums">{t("target.dailyNeeded", { amount: formatCurrency(p.dailyNeeded) })}</p> : null}
      </div>
    </div>
  );
}

/**
 * Compact dashboard card for the current month's target. Renders nothing when no target is set, except for the
 * owner/accountant who get a one-line prompt to set one.
 *   <TargetProgressCard />   (server component)
 */
export async function TargetProgressCard() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  if (profile.role !== "owner" && profile.role !== "accountant" && profile.role !== "pharmacist") return null;
  const data = await loadTargetProgress(await createClient(), profile.store_id);
  const t = await getTranslations("Digest");
  const canSet = profile.role === "owner" || profile.role === "accountant";
  if (!data && !canSet) return null;
  return (
    <section className="rounded-lg border border-border bg-card p-3.5" aria-label={t("target.title")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("target.title")}</h2>
        <Link href="/dashboard/digest#target" className="whitespace-nowrap text-xs font-medium text-primary underline-offset-2 hover:underline">
          {data ? t("health.details") : t("target.setPrompt")}
        </Link>
      </div>
      {data ? <TargetProgressBody data={data} /> : <p className="text-xs text-muted-foreground">{t("target.noTarget")}</p>}
    </section>
  );
}
