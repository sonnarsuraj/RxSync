"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency } from "@/lib/utils";
import type { DayPoint } from "@/lib/dashboard-desktop";

type View = "area" | "bars";
type Range = 7 | 30 | 90;

const W = 700;
const H = 200;
const PAD_TOP = 14;
const BASELINE = H - 10;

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
 * Daily revenue over 7, 30 or 90 days as a smooth area or as columns. Hover along the chart to read any day; with
 * nothing under the pointer it marks the best day. Days are IST calendar days.
 */
export function RevenueAnalyticsChart({ series }: { series: DayPoint[] }) {
  const t = useTranslations("DashboardDesktop");
  const [view, setView] = useState<View>("area");
  const [range, setRange] = useState<Range>(30);
  const [scrub, setScrub] = useState<number | null>(null);

  const data = series.slice(-range);
  const n = data.length;
  const max = Math.max(...data.map((p) => p.total), 0);
  const total = data.reduce((s, p) => s + p.total, 0);
  const bills = data.reduce((s, p) => s + p.count, 0);
  const peakIndex = max > 0 ? data.reduce((best, p, i) => (p.total > data[best].total ? i : best), 0) : -1;
  const active = scrub !== null && scrub < n ? scrub : peakIndex;
  const shown = active >= 0 ? data[active] : null;

  const xOf = (i: number) => (n > 1 ? (i / (n - 1)) * W : W / 2);
  const yOf = (v: number) => (max > 0 ? BASELINE - (v / max) * (BASELINE - PAD_TOP) : BASELINE);
  const points = data.map((p, i) => ({ x: xOf(i), y: yOf(p.total) }));
  const line = smoothPath(points);
  const area = n > 0 ? `${line} L ${points[n - 1].x},${BASELINE} L ${points[0].x},${BASELINE} Z` : "";
  const barW = Math.max(2, (W / Math.max(n, 1)) * 0.62);

  // A handful of evenly spaced date labels under the chart; the last one is always "Today".
  const tickCount = Math.min(n, range === 7 ? 7 : 6);
  const ticks = Array.from({ length: tickCount }, (_, k) => (tickCount > 1 ? Math.round((k / (tickCount - 1)) * (n - 1)) : 0));

  const hasSales = max > 0;

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-heading text-base font-bold tracking-tight">{t("revTitle")}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {t("revPeak")}{" "}
            <strong className="font-semibold text-primary">{peakIndex >= 0 ? formatCurrency(data[peakIndex].total) : "—"}</strong>
            {" · "}
            {t("revTotal", { days: range })} <strong className="font-semibold text-foreground">{formatCurrency(total)}</strong>
            {" · "}
            {t("revAvgBill")} <strong className="font-semibold text-foreground">{bills > 0 ? formatCurrency(total / bills) : "—"}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border bg-muted p-0.5" role="group" aria-label={t("revView")}>
            {(["area", "bars"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                  view === v ? "border border-border bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(v === "area" ? "viewArea" : "viewColumns")}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-border bg-muted p-0.5" role="group" aria-label={t("revRange")}>
            {([7, 30, 90] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => {
                  setRange(r);
                  setScrub(null);
                }}
                className={cn(
                  "h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors",
                  range === r ? "border border-border bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="relative h-[220px] w-full [touch-action:pan-y]"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width === 0 || n === 0) return;
          const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          setScrub(Math.round(frac * (n - 1)));
        }}
        onPointerLeave={() => setScrub(null)}
        onPointerCancel={() => setScrub(null)}
        role="img"
        aria-label={t("revAria", { days: range, total: formatCurrency(total) })}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="deskRevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
              <stop offset="60%" stopColor="var(--primary)" stopOpacity="0.08" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={BASELINE - f * (BASELINE - PAD_TOP)} y2={BASELINE - f * (BASELINE - PAD_TOP)} stroke="var(--border)" strokeOpacity="0.6" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2={W} y1={BASELINE} y2={BASELINE} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
          {view === "area" ? (
            <>
              <path d={area} fill="url(#deskRevFill)" />
              <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </>
          ) : (
            data.map((p, i) => (
              <rect
                key={p.date}
                x={xOf(i) - barW / 2}
                y={yOf(p.total)}
                width={barW}
                height={Math.max(BASELINE - yOf(p.total), p.total > 0 ? 2 : 0)}
                rx="2"
                fill="var(--primary)"
                fillOpacity={i === active ? 1 : 0.45}
              />
            ))
          )}
        </svg>

        {shown && hasSales ? (
          <>
            {view === "area" ? (
              <>
                <span
                  className="pointer-events-none absolute top-0 bottom-[10px] w-px border-l border-dashed border-muted-foreground/60"
                  style={{ left: `${(points[active].x / W) * 100}%` }}
                />
                <span
                  className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary"
                  style={{ left: `${(points[active].x / W) * 100}%`, top: `${(points[active].y / H) * 100}%` }}
                />
              </>
            ) : null}
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg"
              style={{
                left: `${Math.min(92, Math.max(8, (points[active].x / W) * 100))}%`,
                top: `${(points[active].y / H) * 100 + (points[active].y / H < 0.35 ? 6 : -4)}%`,
                transform: points[active].y / H < 0.35 ? "translate(-50%, 0)" : "translate(-50%, -100%)",
              }}
            >
              <div className="text-[0.6875rem] text-background/60">{shown.label}</div>
              <div className="text-sm font-bold tabular-nums text-emerald-300 dark:text-emerald-700">{formatCurrency(shown.total)}</div>
              <div className="text-[0.6875rem] text-background/75">{t("tipBills", { count: shown.count })}</div>
            </div>
          </>
        ) : null}

        {!hasSales ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">{t("revEmpty")}</p>
        ) : null}
      </div>

      <div className="flex justify-between gap-2 border-t border-border pt-2 text-[0.6875rem] text-muted-foreground tabular-nums">
        {ticks.map((i, k) => (
          <span key={`${i}-${k}`} className={cn("whitespace-nowrap", i === active && hasSales && "font-bold text-primary", i === n - 1 && "font-bold text-foreground")}>
            {i === n - 1 ? t("today") : data[i]?.label}
          </span>
        ))}
      </div>
    </section>
  );
}
