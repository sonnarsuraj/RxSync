import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { loadHealth } from "@/lib/owner-data";
import { weakestParts, type HealthResult } from "@/lib/health-score";
import { cn } from "@/lib/utils";

export function healthTone(score: number): { stroke: string; text: string } {
  if (score >= 70) return { stroke: "stroke-emerald-600 dark:stroke-emerald-400", text: "text-emerald-700 dark:text-emerald-400" };
  if (score >= 55) return { stroke: "stroke-amber-500", text: "text-amber-700 dark:text-amber-300" };
  return { stroke: "stroke-red-600 dark:stroke-red-400", text: "text-red-700 dark:text-red-300" };
}

export function ScoreRing({ score, size = 72, label }: { score: number; size?: number; label?: string }) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const tone = healthTone(score);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label ?? String(score)}>
      <svg viewBox="0 0 72 72" width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, score)) / 100)}
          className={tone.stroke}
        />
      </svg>
      <span className={cn("absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums", tone.text)}>{score}</span>
    </div>
  );
}

/**
 * Dashboard card: store health score ring + the three weakest parts with hints, linking to /dashboard/digest.
 *   <StoreHealthCard />   (server component; renders nothing for roles without access)
 */
export async function StoreHealthCard({ result }: { result?: HealthResult } = {}) {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  if (profile.role !== "owner" && profile.role !== "accountant" && profile.role !== "pharmacist") return null;
  const health = result ?? (await loadHealth(await createClient(), profile.store_id));
  const t = await getTranslations("Digest");
  const weak = weakestParts(health, 3);
  return (
    <section className="rounded-lg border border-border bg-card p-3.5" aria-label={t("health.title")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("health.title")}</h2>
        <Link href="/dashboard/digest" className="whitespace-nowrap text-xs font-medium text-primary underline-offset-2 hover:underline">
          {t("health.details")}
        </Link>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <div className="flex flex-col items-center gap-1">
          <ScoreRing score={health.score} label={`${health.score} ${t("health.outOf")}`} />
          <span className="text-xs font-medium text-muted-foreground">{t("health.grade", { grade: health.grade })}</span>
        </div>
        <ul className="flex min-w-0 flex-1 flex-col gap-2">
          {weak.map((p) => (
            <li key={p.key} className="min-w-0 text-xs">
              <p className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{t(`health.parts.${p.key}`)}</span>
                <span className={cn("shrink-0 tabular-nums font-semibold", healthTone(p.score).text)}>{p.score}</span>
              </p>
              <p className="text-muted-foreground">{t(`health.hints.${p.hintKey}`, p.hintParams)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
