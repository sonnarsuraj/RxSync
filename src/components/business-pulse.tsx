import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { loadHealth, loadTargetProgress } from "@/lib/owner-data";
import { weakestParts } from "@/lib/health-score";
import { formatCurrency, cn } from "@/lib/utils";
import { ScoreRing, healthTone } from "@/components/store-health-card";

const eyebrow = "text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground";
const linkClass = "whitespace-nowrap text-xs font-medium text-primary underline-offset-2 hover:underline";

/**
 * One slim card for the owner's two "how are we doing" numbers: this month's sales target (left) and the store health
 * score with its weakest areas (right). Sits low on the desktop dashboard, after the charts; nothing here is urgent, so
 * it never competes with today's sales. Renders nothing for roles without access.
 *   <BusinessPulse />   (server component, no props)
 */
export async function BusinessPulse() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  const role = profile.role;
  if (role !== "owner" && role !== "accountant" && role !== "pharmacist") return null;
  const canSetTarget = role === "owner" || role === "accountant";

  const supabase = await createClient();
  const [target, health, t] = await Promise.all([
    loadTargetProgress(supabase, profile.store_id),
    loadHealth(supabase, profile.store_id),
    getTranslations("Digest"),
  ]);
  const weak = weakestParts(health, 3);
  const showTarget = !!target || canSetTarget;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]" aria-label={t("health.title")}>
      <div className={cn("grid divide-y divide-border", showTarget && "@[50rem]:grid-cols-2 @[50rem]:divide-x @[50rem]:divide-y-0")}>
        {showTarget ? (
          <div className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className={eyebrow}>{t("target.title")}</h2>
              <Link href="/dashboard/digest#target" className={linkClass}>
                {target ? t("health.details") : t("target.setPrompt")}
              </Link>
            </div>

            {target ? (
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <p className="font-heading text-2xl font-bold tabular-nums tracking-tight">{formatCurrency(target.progress.achieved)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t("target.ofTarget", { percent: target.progress.pct, target: formatCurrency(target.progress.target) })}
                  </p>
                </div>
                <div
                  className="relative h-2.5 rounded-full bg-muted"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(100, target.progress.pct))}
                >
                  <div
                    className={cn("h-full rounded-full", target.progress.onTrack ? "bg-primary" : "bg-amber-500")}
                    style={{ width: `${Math.min(100, target.progress.pct)}%` }}
                  />
                  {/* Where the month is today: being left of the bar's end means behind pace */}
                  <span
                    className="absolute -top-1 h-4.5 w-0.5 rounded bg-foreground/70"
                    style={{ left: `${target.progress.monthOver ? 100 : Math.min(100, (target.progress.elapsedDays / target.progress.daysInMonth) * 100)}%` }}
                    aria-hidden
                  />
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {target.progress.achieved >= target.progress.target ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">{t("target.reached")}</span>
                  ) : target.progress.onTrack ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                      {target.progress.paceDiff > 0 ? t("target.ahead", { amount: formatCurrency(target.progress.paceDiff) }) : t("target.onTrack")}
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
                      {t("target.behind", { amount: formatCurrency(Math.abs(target.progress.paceDiff)) })}
                    </span>
                  )}
                  <span className="text-muted-foreground tabular-nums">{t("target.dayOf", { day: target.progress.elapsedDays, total: target.progress.daysInMonth })}</span>
                  <span className="text-muted-foreground tabular-nums">
                    · {t("target.projected")} <span className="font-medium text-foreground">{formatCurrency(target.progress.projected)}</span>
                  </span>
                </p>
              </div>
            ) : (
              <div className="flex flex-1 items-center">
                <p className="text-sm text-muted-foreground">{t("target.noTarget")}</p>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className={eyebrow}>{t("health.title")}</h2>
            <Link href="/dashboard/digest" className={linkClass}>
              {t("health.details")}
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-center gap-0.5">
              <ScoreRing score={health.score} size={64} label={`${health.score} ${t("health.outOf")}`} />
              <span className="text-[0.6875rem] font-medium text-muted-foreground">{t("health.grade", { grade: health.grade })}</span>
            </div>
            <ul className="flex min-w-0 flex-1 flex-col gap-2">
              {weak.map((p, i) => (
                <li key={p.key} className="min-w-0 text-xs">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{t(`health.parts.${p.key}`)}</span>
                    <span className={cn("shrink-0 font-semibold tabular-nums", healthTone(p.score).text)}>{p.score}</span>
                  </p>
                  <div className="mt-1 h-1 rounded-full bg-muted" aria-hidden>
                    <div className={cn("h-full rounded-full", p.score >= 70 ? "bg-emerald-500" : p.score >= 55 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${Math.min(100, Math.max(0, p.score))}%` }} />
                  </div>
                  {/* Only the weakest area gets its hint: one sentence of "what to do", not three */}
                  {i === 0 ? <p className="mt-1 text-muted-foreground">{t(`health.hints.${p.hintKey}`, p.hintParams)}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
