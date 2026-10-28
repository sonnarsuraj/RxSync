"use client";

import { useTranslations } from "next-intl";
import { formatCurrency } from "@/lib/utils";
import { formatCompactInr, paymentMix } from "@/lib/dashboard-desktop";
import { useInView } from "@/lib/use-in-view";

const SLICE_COLOR: Record<string, string> = {
  cash: "var(--chart-1)",
  upi: "var(--chart-2)",
  card: "var(--chart-4)",
  credit: "var(--chart-3)",
};

/**
 * Where the last 30 days of sales were collected: cash, UPI, card, or left on udhaar. The four parts come from the same
 * split the Daily Collection page uses, so they add back up to the billed total; the badge only says "Reconciled" when
 * they really do.
 */
export function PaymentDonutChart({
  cash,
  upi,
  card,
  credit,
  billedTotal,
}: {
  cash: number;
  upi: number;
  card: number;
  credit: number;
  billedTotal: number;
}) {
  const t = useTranslations("DashboardDesktop");
  const [ref, inView] = useInView<HTMLElement>(0.3);
  const mix = paymentMix([
    { key: "cash", amount: cash },
    { key: "upi", amount: upi },
    { key: "card", amount: card },
    { key: "credit", amount: credit },
  ]);
  const reconciled = mix.total > 0 && Math.abs(mix.total - billedTotal) < 1;
  const label: Record<string, string> = { cash: t("mixCash"), upi: t("mixUpi"), card: t("mixCard"), credit: t("mixCredit") };

  // Where each slice starts along the ring (running total of the slices before it).
  const starts = mix.slices.map((_, i) => mix.slices.slice(0, i).reduce((sum, p) => sum + p.pct, 0));
  return (
    <section ref={ref} className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-heading text-base font-bold tracking-tight">{t("mixTitle")}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("mixSub")}</p>
        </div>
        {reconciled ? (
          <span title={t("mixReconciledHint")} className="shrink-0 cursor-help whitespace-nowrap rounded-full border border-chart-2/30 bg-chart-2/10 px-2 py-0.5 text-[0.6875rem] font-bold text-chart-2">
            {t("mixReconciled")}
          </span>
        ) : null}
      </div>

      {mix.total === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <p className="text-sm text-muted-foreground">{t("mixEmpty")}</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="relative size-[150px]">
            <svg viewBox="0 0 42 42" className="size-full -rotate-90" role="img" aria-label={t("mixAria", { total: formatCurrency(mix.total) })}>
              <circle cx="21" cy="21" r="15.91549430918954" fill="none" stroke="var(--muted)" strokeWidth="4.5" />
              {mix.slices.map((s, i) => (
                  <circle
                    key={s.key}
                    cx="21"
                    cy="21"
                    r="15.91549430918954"
                    fill="none"
                    stroke={SLICE_COLOR[s.key]}
                    strokeWidth="4.5"
                    // each slice sweeps round in turn once the card is on screen
                    strokeDasharray={inView ? `${s.pct} ${100 - s.pct}` : "0 100"}
                    strokeDashoffset={-starts[i]}
                    style={{ transition: "stroke-dasharray 900ms cubic-bezier(0.4,0,0.2,1)", transitionDelay: `${i * 160}ms` }}
                  />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">{t("mixTotal30")}</span>
              <span className="font-heading text-xl font-extrabold leading-tight tabular-nums">{formatCompactInr(mix.total)}</span>
            </div>
          </div>

          <ul className="flex w-full flex-col gap-2">
            {mix.slices.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-2 whitespace-nowrap text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: SLICE_COLOR[s.key] }} />
                  {label[s.key]}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatCurrency(s.amount)}</span>
                  <span className="rounded-full bg-muted px-1.5 py-px text-[0.6875rem] font-semibold tabular-nums text-muted-foreground">{s.pct}%</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
