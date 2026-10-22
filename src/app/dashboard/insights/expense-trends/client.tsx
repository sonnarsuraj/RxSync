"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Receipt } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/metric-card";
import { formatCompactInr } from "@/lib/dashboard-desktop";
import { monthLabel } from "@/lib/month-utils";
import type { ExpenseTrend } from "@/lib/expense-trends";
import { useInView } from "@/lib/use-in-view";
import { cn, formatCurrency } from "@/lib/utils";
import { CsvButton } from "../_shared/csv-button";
import { EmptyState } from "../_shared/empty-state";
import { DeltaChip } from "../_money/delta-chip";
import { useCategoryLabel } from "../_money/use-category-label";

const MAX_SERIES = 5; // biggest categories get their own colour; everything else is folded into "Other"
const OTHER = "__rest__";
const PALETTE = ["#059669", "#0ea5e9", "#f59e0b", "#8b5cf6", "#f43f5e", "#94a3b8"];

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setW(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function ExpenseTrendsClient({ trend }: { trend: ExpenseTrend }) {
  const t = useTranslations("MoneyInsights");
  const catLabel = useCategoryLabel();
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [chartRef, inView] = useInView<HTMLDivElement>(0.25);
  const [hover, setHover] = useState<number | null>(null);

  if (trend.total === 0) {
    return <EmptyState icon={<Receipt className="size-5" />} title={t("noExpenses")} hint={t("noExpensesHint")} />;
  }

  const series = trend.categories.slice(0, MAX_SERIES);
  const hasRest = trend.categories.length > MAX_SERIES;
  const keys = hasRest ? [...series, OTHER] : series;
  const label = (k: string) => (k === OTHER ? t("otherCategories") : catLabel(k));
  const valueOf = (monthIdx: number, k: string) =>
    k === OTHER
      ? trend.categories.slice(MAX_SERIES).reduce((s, c) => s + (trend.cells[monthIdx][c] ?? 0), 0)
      : (trend.cells[monthIdx][k] ?? 0);

  const n = trend.months.length;
  const H = 240;
  const padL = 44;
  const padR = 8;
  const padT = 12;
  const padB = 26;
  const W = Math.max(width, 280);
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxTotal = Math.max(...trend.monthTotals, 1);
  const niceMax = (() => {
    const mag = Math.pow(10, Math.floor(Math.log10(maxTotal)));
    const f = maxTotal / mag;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  })();
  const slot = plotW / n;
  const barW = Math.min(44, slot * 0.64);
  const y = (v: number) => padT + plotH - (v / niceMax) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  const last = n - 1;

  const csvHeader = [t("month"), ...trend.categories.map(catLabel), t("total")];
  const csvRows = trend.months.map((mk, i) => [monthLabel(mk), ...trend.categories.map((c) => (trend.cells[i][c] ?? 0).toFixed(2)), trend.monthTotals[i].toFixed(2)]);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label={t("etTotal", { count: n })} value={formatCurrency(trend.total)} />
        <MetricCard label={monthLabel(trend.months[last])} value={formatCurrency(trend.monthTotals[last])} hint={n > 1 ? t("etVsPrev", { month: monthLabel(trend.months[last - 1], false) }) : undefined} />
        <MetricCard label={t("etAvg")} value={formatCurrency(trend.total / n)} />
        <MetricCard label={t("etTop")} value={catLabel(trend.categories[0])} hint={formatCurrency(trend.categoryTotals[0].amount)} />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle className="text-base">{t("etChartTitle")}</CardTitle>
            {trend.momChangePct !== null ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {t("etMom")} <DeltaChip cur={trend.monthTotals[last]} prev={trend.monthTotals[last - 1]} goodWhenUp={false} />
              </p>
            ) : null}
          </div>
          <CsvButton filename="expense-trends.csv" header={csvHeader} rows={csvRows} label={t("csv")} />
        </CardHeader>
        <CardContent>
          <div ref={chartRef}>
            <div ref={boxRef} className="w-full">
              <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("etChartTitle")} className="block max-w-full">
                {ticks.map((v) => (
                  <g key={v}>
                    <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="currentColor" className="text-border" strokeWidth={1} />
                    <text x={padL - 6} y={y(v) + 3.5} textAnchor="end" className="fill-muted-foreground" fontSize={10.5}>
                      {formatCompactInr(v)}
                    </text>
                  </g>
                ))}
                {trend.months.map((mk, i) => {
                  const x = padL + slot * i + (slot - barW) / 2;
                  let acc = 0;
                  return (
                    <g
                      key={mk}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                      tabIndex={0}
                      aria-label={`${monthLabel(mk)}: ${formatCurrency(trend.monthTotals[i])}`}
                      opacity={hover === null || hover === i ? 1 : 0.55}
                    >
                      <rect x={padL + slot * i} y={padT} width={slot} height={plotH} fill="transparent" />
                      {keys.map((k, ki) => {
                        const v = valueOf(i, k);
                        if (v <= 0) return null;
                        const h = (v / niceMax) * plotH;
                        const top = y(acc + v);
                        acc += v;
                        return (
                          <rect
                            key={k}
                            x={x}
                            y={top}
                            width={barW}
                            height={Math.max(h - 1, 0.5)}
                            rx={2}
                            fill={PALETTE[ki % PALETTE.length]}
                            className={cn("rx-bar", inView && "rx-play")}
                            style={{ ["--rx-delay" as string]: `${i * 70 + ki * 40}ms` }}
                          />
                        );
                      })}
                      <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-muted-foreground" fontSize={10.5}>
                        {monthLabel(mk, false)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="mt-1 min-h-[2.25rem] text-xs text-muted-foreground" aria-live="polite">
              {hover !== null ? (
                <span className="tabular-nums">
                  <strong className="text-foreground">{monthLabel(trend.months[hover])}</strong>: {formatCurrency(trend.monthTotals[hover])}
                  {keys
                    .map((k) => [k, valueOf(hover, k)] as const)
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => ` · ${label(k)} ${formatCurrency(v)}`)
                    .join("")}
                </span>
              ) : (
                t("etHoverHint")
              )}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
              {keys.map((k, ki) => (
                <li key={k} className="flex items-center gap-1.5 text-xs">
                  <span className="size-2.5 rounded-sm" style={{ background: PALETTE[ki % PALETTE.length] }} aria-hidden />
                  {label(k)}
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("etTopCategories")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {trend.categoryTotals.slice(0, 8).map((c) => (
                <li key={c.category} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-medium">{catLabel(c.category)}</span>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums">
                      <DeltaChip cur={c.lastMonth} prev={c.prevMonth} goodWhenUp={false} />
                      {formatCurrency(c.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(c.sharePct, 1)}%` }} />
                  </div>
                  <span className="text-[0.6875rem] text-muted-foreground">{t("etShare", { pct: c.sharePct })}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("etByMonth")}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ul>
              {trend.months
                .map((mk, i) => ({ mk, i }))
                .reverse()
                .map(({ mk, i }) => (
                  <li key={mk} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-b-0">
                    <span>{monthLabel(mk)}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {i > 0 ? <DeltaChip cur={trend.monthTotals[i]} prev={trend.monthTotals[i - 1]} goodWhenUp={false} /> : null}
                      <span className="font-medium">{formatCurrency(trend.monthTotals[i])}</span>
                    </span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
