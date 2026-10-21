"use client";

import { useTranslations } from "next-intl";
import { formatCompactInr, hourLabel, paymentMix, type HourBucket } from "@/lib/dashboard-desktop";
import { cn, formatCurrency } from "@/lib/utils";

const SLICE_COLOR: Record<string, string> = {
  cash: "var(--chart-1)",
  upi: "var(--chart-2)",
  card: "var(--chart-4)",
  credit: "var(--chart-3)",
};

/**
 * Phone-sized "how did the month go" card: a stacked bar of how the last 30 days were collected (cash / UPI / card /
 * udhaar) and a strip of bills per hour so the busy hours are visible at a glance. The desktop has a donut and a larger
 * rush chart in app/dashboard/components; this one is deliberately simpler so it reads on a narrow screen.
 */
export function DashboardInsightsCard({
  mix,
  hours,
}: {
  mix: { cash: number; upi: number; card: number; credit: number };
  hours: HourBucket[];
}) {
  const t = useTranslations("DashboardDesktop");
  const split = paymentMix([
    { key: "cash", amount: mix.cash },
    { key: "upi", amount: mix.upi },
    { key: "card", amount: mix.card },
    { key: "credit", amount: mix.credit },
  ]);
  const label: Record<string, string> = { cash: t("mixCash"), upi: t("mixUpi"), card: t("mixCard"), credit: t("mixCredit") };
  const max = Math.max(1, ...hours.map((h) => h.count));
  const hasHours = hours.some((h) => h.count > 0);
  if (split.total === 0 && !hasHours) return null;

  const busiest = hours.filter((h) => h.peak);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      {split.total > 0 ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("mixTitle")}</h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("mixTotal30")} {formatCompactInr(split.total)}
            </span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={t("mixAria", { total: formatCurrency(split.total) })}>
            {split.slices.map((s) => (
              <span key={s.key} style={{ width: `${s.pct}%`, background: SLICE_COLOR[s.key] }} />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {split.slices.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-2 whitespace-nowrap">
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: SLICE_COLOR[s.key] }} />
                  <span className="truncate">{label[s.key]}</span>
                </span>
                <span className="font-semibold tabular-nums">{s.pct}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasHours ? (
        <div className={cn("flex flex-col gap-2", split.total > 0 && "border-t border-dashed border-border pt-3.5")}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("rushTitle")}</h2>
            {busiest.length > 0 ? (
              <span className="truncate text-xs font-medium text-primary tabular-nums">
                {hourLabel(busiest[0].hour)}
                {busiest.length > 1 ? `–${hourLabel(busiest[busiest.length - 1].hour)}` : ""}
              </span>
            ) : null}
          </div>
          <div className="flex h-14 items-end gap-1" role="img" aria-label={t("rushAria")}>
            {hours.map((h) => (
              <span
                key={h.hour}
                title={t("rushTip", { hour: hourLabel(h.hour), count: h.count })}
                className={cn("flex-1 rounded-t-sm", h.peak ? "bg-primary" : "bg-border")}
                style={{ height: h.count > 0 ? `${Math.max(8, (h.count / max) * 100)}%` : "2px" }}
              />
            ))}
          </div>
          <div className="flex justify-between text-[0.6875rem] text-muted-foreground tabular-nums">
            <span>{hourLabel(hours[0].hour)}</span>
            <span>{hourLabel(hours[hours.length - 1].hour)}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
