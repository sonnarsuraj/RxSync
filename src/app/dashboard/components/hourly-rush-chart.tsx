"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { hourLabel, type HourBucket } from "@/lib/dashboard-desktop";
import { useInView } from "@/lib/use-in-view";

/**
 * Bills per hour over the last 30 days, so the owner can see when the counter is busiest and staff for it. Busy hours
 * (at least 70% of the busiest hour) are highlighted; they come from the store's own bills, not an assumed schedule.
 */
export function HourlyRushChart({ hours }: { hours: HourBucket[] }) {
  const t = useTranslations("DashboardDesktop");
  const [ref, inView] = useInView<HTMLElement>(0.3);
  const max = Math.max(1, ...hours.map((h) => h.count));
  const total = hours.reduce((s, h) => s + h.count, 0);

  return (
    <section ref={ref} className="flex flex-col gap-3.5 rounded-2xl border border-border bg-card px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-heading text-base font-bold tracking-tight">{t("rushTitle")}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("rushSub")}</p>
        </div>
        {total > 0 ? (
          <div className="flex items-center gap-3 whitespace-nowrap text-xs">
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="size-2 rounded-sm bg-primary" /> {t("rushPeak")}
            </span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="size-2 rounded-sm bg-border" /> {t("rushStandard")}
            </span>
          </div>
        ) : null}
      </div>

      {total === 0 ? (
        <div className="flex items-center justify-center py-8 text-center">
          <p className="text-sm text-muted-foreground">{t("rushEmpty")}</p>
        </div>
      ) : (
        <div role="img" aria-label={t("rushAria")}>
          <div className="flex h-[84px] items-end gap-2 border-b border-border pt-3">
            {hours.map((h, i) => (
              <div
                key={h.hour}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={t("rushTip", { hour: hourLabel(h.hour), count: h.count })}
                className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none focus-visible:rounded-t focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
              >
                <div
                  className={cn(
                    "rx-bar w-full rounded-t transition-colors",
                    inView && "rx-play",
                    h.peak ? "bg-primary" : "bg-border group-hover:bg-muted-foreground/50 group-focus-visible:bg-muted-foreground/50",
                  )}
                  style={{ height: h.count > 0 ? `${Math.max(6, (h.count / max) * 100)}%` : "2px", "--rx-delay": `${i * 45}ms` } as React.CSSProperties}
                />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[0.6875rem] font-medium text-slate-100 shadow-md tabular-nums group-hover:block group-focus-visible:block dark:border-slate-700 dark:bg-slate-800">
                  {t("rushTip", { hour: hourLabel(h.hour), count: h.count })}
                </span>
              </div>
            ))}
          </div>
          <div className="flex gap-2 pt-1.5 text-[0.6875rem] text-muted-foreground tabular-nums">
            {hours.map((h) => (
              <span key={h.hour} className={cn("flex-1 whitespace-nowrap text-center", h.peak && "font-bold text-primary")}>
                {hourLabel(h.hour).replace(" ", "")}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
