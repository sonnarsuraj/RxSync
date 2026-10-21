"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency } from "@/lib/utils";

export type TrendPoint = { date: string; label: string; total: number; count: number };

type Metric = "revenue" | "bills";

const W = 350;
const H = 90;
const PAD = 8;

function smoothPath(points: { x: number; y: number }[]) {
  if (points.length === 0) return "";
  let d = `M ${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const mid = (points[i - 1].x + points[i].x) / 2;
    d += ` C ${mid},${points[i - 1].y} ${mid},${points[i].y} ${points[i].x},${points[i].y}`;
  }
  return d;
}

/**
 * Sales over the last 7 or 30 days, as revenue or as number of bills. Touch or hover along the chart to read any
 * day; with nothing under the finger it points at the best day. Days are IST calendar days.
 */
export function DashboardTrendCard({ data }: { data: TrendPoint[] }) {
  const t = useTranslations("DashboardHome");
  const [metric, setMetric] = useState<Metric>("revenue");
  const [days, setDays] = useState<7 | 30>(7);
  const [scrub, setScrub] = useState<number | null>(null);

  const series = data.slice(-days);
  const value = (p: TrendPoint) => (metric === "revenue" ? p.total : p.count);
  const fmt = (n: number) => (metric === "revenue" ? formatCurrency(n) : String(n));
  const max = Math.max(...series.map(value), 0);
  const sum = series.reduce((s, p) => s + value(p), 0);
  const peakIndex = max > 0 ? series.reduce((best, p, i) => (value(p) > value(series[best]) ? i : best), 0) : -1;
  const n = series.length;

  const points = series.map((p, i) => ({
    x: n > 1 ? (i / (n - 1)) * W : W / 2,
    y: max > 0 ? H - PAD - (value(p) / max) * (H - 2 * PAD) : H - PAD,
  }));
  const line = smoothPath(points);
  const area = n > 0 ? `${line} L ${points[n - 1].x},${H} L ${points[0].x},${H} Z` : "";

  const active = scrub !== null && scrub < n ? scrub : peakIndex;
  const shown = active >= 0 ? series[active] : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">{metric === "revenue" ? t("trendRevenue") : t("trendBills")}</h2>
          <button
            type="button"
            onClick={() => setMetric(metric === "revenue" ? "bills" : "revenue")}
            className="rounded-full border border-border px-2 py-0.5 text-[0.6875rem] text-muted-foreground transition-colors hover:bg-muted"
          >
            {metric === "revenue" ? t("switchToBills") : t("switchToRevenue")}
          </button>
        </div>
        <div className="flex rounded-full border border-border p-0.5" role="group">
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => {
                setDays(d);
                setScrub(null);
              }}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[0.6875rem] font-medium transition-colors",
                days === d ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(d === 7 ? "range7" : "range30")}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-2 min-h-4 text-xs text-muted-foreground tabular-nums">
        {shown ? `${shown.label} · ${fmt(value(shown))}${metric === "revenue" ? ` · ${shown.count}` : ""}` : t("trendEmpty")}
      </p>

      <div
        className="relative mt-1 h-[90px] w-full [touch-action:pan-y]"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width === 0 || n === 0) return;
          const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          setScrub(Math.round(frac * (n - 1)));
        }}
        onPointerLeave={() => setScrub(null)}
        onPointerCancel={() => setScrub(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="dashTrendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#dashTrendFill)" />
          <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {shown ? (
          <span
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary"
            style={{ left: `${(points[active].x / W) * 100}%`, top: `${(points[active].y / H) * 100}%` }}
          />
        ) : null}
      </div>

      <div className="mt-2 flex justify-between gap-2 text-[0.6875rem] text-muted-foreground tabular-nums">
        <span>{series[0]?.label ?? ""}</span>
        <span className="truncate">{t("trendTotal", { value: fmt(sum), days: n })}</span>
        <span>{t("trendToday")}</span>
      </div>
    </section>
  );
}
