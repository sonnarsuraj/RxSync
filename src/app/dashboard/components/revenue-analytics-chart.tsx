"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency } from "@/lib/utils";
import { useInView } from "@/lib/use-in-view";
import type { DayPoint } from "@/lib/dashboard-desktop";

type View = "area" | "bars";
type Range = 7 | 30 | 90;
type Pt = { x: number; y: number };

const H = 200; // drawing height in px; the width is measured so nothing is ever stretched
const PAD_X = 10;
const PAD_TOP = 14;
const BASELINE = H - 10;

/**
 * Smooth curve through the points that never overshoots: a monotone cubic (Fritsch-Carlson), so a quiet day between two
 * busy ones can't dip below zero the way a plain bezier would.
 */
function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M ${pts[0].x},${pts[0].y}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    m.push((pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x || 1));
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M ${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C ${pts[i].x + h},${pts[i].y + t[i] * h} ${pts[i + 1].x - h},${pts[i + 1].y - t[i + 1] * h} ${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}

/**
 * Daily revenue over 7, 30 or 90 days as a smooth area or as columns. When the card scrolls into view the line draws
 * itself left to right, the fill fades in, and the last point lands with a soft pulsing glow. Hover along the chart to
 * read any day; with nothing under the pointer it marks the best day. Days are IST calendar days.
 */
export function RevenueAnalyticsChart({ series }: { series: DayPoint[] }) {
  const t = useTranslations("DashboardDesktop");
  const [view, setView] = useState<View>("area");
  const [range, setRange] = useState<Range>(30);
  const [scrub, setScrub] = useState<number | null>(null);
  const [cardRef, inView] = useInView<HTMLElement>(0.3);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [W, setW] = useState(700);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setW(Math.max(280, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = series.slice(-range);
  const n = data.length;
  const max = Math.max(...data.map((p) => p.total), 0);
  const total = data.reduce((s, p) => s + p.total, 0);
  const bills = data.reduce((s, p) => s + p.count, 0);
  const peakIndex = max > 0 ? data.reduce((best, p, i) => (p.total > data[best].total ? i : best), 0) : -1;
  const active = scrub !== null && scrub < n ? scrub : peakIndex;
  const shown = active >= 0 ? data[active] : null;
  const hasSales = max > 0;

  const xOf = (i: number) => (n > 1 ? PAD_X + (i / (n - 1)) * (W - 2 * PAD_X) : W / 2);
  // One huge day would flatten every other day: when the peak is far above a typical busy day, trim the axis and let
  // the peak touch the top (its real value still shows in the header and tooltip).
  const sorted = data.map((p) => p.total).filter((v) => v > 0).sort((a, b) => a - b);
  const p90 = sorted.length > 0 ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] : 0;
  const trimmed = p90 > 0 && max > p90 * 2.5;
  const scaleMax = trimmed ? p90 * 1.6 : max;
  const yOf = (v: number) => (scaleMax > 0 ? Math.max(PAD_TOP, BASELINE - (v / scaleMax) * (BASELINE - PAD_TOP)) : BASELINE);
  // The same number of days just before this period, drawn faint so up or down is visible at a glance.
  const prevData = series.slice(-2 * range, -range);
  const prevTotal = prevData.reduce((s, p) => s + p.total, 0);
  const prevLine = view === "area" && prevData.length === n && prevTotal > 0 ? monotonePath(prevData.map((p, i) => ({ x: xOf(i), y: yOf(p.total) }))) : "";
  const points: Pt[] = data.map((p, i) => ({ x: xOf(i), y: yOf(p.total) }));
  const line = monotonePath(points);
  const area = n > 0 ? `${line} L ${points[n - 1].x},${BASELINE} L ${points[0].x},${BASELINE} Z` : "";
  const slot = (W - 2 * PAD_X) / Math.max(n - 1, 1);
  const barW = Math.max(2, Math.min(slot * 0.62, 28));
  const last = points[n - 1];
  const peak = peakIndex >= 0 ? points[peakIndex] : null;

  // A handful of evenly spaced date labels under the chart; the last one is always "Today".
  const tickCount = Math.min(n, range === 7 ? 7 : 6);
  const ticks = Array.from({ length: tickCount }, (_, k) => (tickCount > 1 ? Math.round((k / (tickCount - 1)) * (n - 1)) : 0));

  // The draw replays when the period or style changes, and only starts once the card is on screen.
  const playKey = `${view}-${range}`;
  const play = inView ? "rx-play" : "";
  const tipBelow = active >= 0 && points[active].y / H < 0.35;

  return (
    <section ref={cardRef} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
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
        ref={boxRef}
        className="relative w-full [touch-action:pan-y]"
        style={{ height: H }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width === 0 || n === 0) return;
          const frac = Math.min(1, Math.max(0, (e.clientX - rect.left - PAD_X) / (rect.width - 2 * PAD_X)));
          setScrub(Math.round(frac * (n - 1)));
        }}
        onPointerLeave={() => setScrub(null)}
        onPointerCancel={() => setScrub(null)}
        role="img"
        aria-label={t("revAria", { days: range, total: formatCurrency(total) })}
      >
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="deskRevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
              <stop offset="60%" stopColor="var(--primary)" stopOpacity="0.08" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={BASELINE - f * (BASELINE - PAD_TOP)} y2={BASELINE - f * (BASELINE - PAD_TOP)} stroke="var(--border)" strokeOpacity="0.6" />
          ))}
          <line x1="0" x2={W} y1={BASELINE} y2={BASELINE} stroke="var(--border)" />

          {prevLine ? <path d={prevLine} fill="none" stroke="var(--muted-foreground)" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" /> : null}
          {view === "area" ? (
            <g key={playKey}>
              {hasSales ? <path d={area} fill="url(#deskRevFill)" className={cn("rx-fade", play)} style={{ "--rx-delay": "1300ms" } as React.CSSProperties} /> : null}
              {hasSales ? (
                <path
                  d={line}
                  pathLength={1}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={cn("rx-line", play)}
                />
              ) : null}
              {peak && peakIndex !== n - 1 ? (
                <circle
                  cx={peak.x}
                  cy={peak.y}
                  r="5"
                  fill="var(--primary)"
                  stroke="var(--card)"
                  strokeWidth="2"
                  className={cn("rx-dot", play)}
                  style={{ "--rx-delay": "1500ms" } as React.CSSProperties}
                />
              ) : null}
              {last && hasSales ? (
                <g>
                  <circle cx={last.x} cy={last.y} r="5" fill="var(--primary)" className={cn("rx-ring", play)} style={{ "--rx-delay": "2200ms" } as React.CSSProperties} />
                  <circle cx={last.x} cy={last.y} r="5" fill="var(--primary)" className={cn("rx-ring", play)} style={{ "--rx-delay": "3200ms" } as React.CSSProperties} />
                  <circle
                    cx={last.x}
                    cy={last.y}
                    r="5.5"
                    fill="var(--primary)"
                    stroke="var(--card)"
                    strokeWidth="2"
                    className={cn("rx-dot", play)}
                    style={{ "--rx-delay": "1900ms" } as React.CSSProperties}
                  />
                </g>
              ) : null}
            </g>
          ) : (
            <g key={playKey}>
              {data.map((p, i) => (
                <rect
                  key={p.date}
                  x={xOf(i) - barW / 2}
                  y={yOf(p.total)}
                  width={barW}
                  height={Math.max(BASELINE - yOf(p.total), p.total > 0 ? 2 : 0)}
                  rx="2"
                  fill="var(--primary)"
                  fillOpacity={i === active ? 1 : 0.45}
                  className={cn("rx-bar", play)}
                  style={{ "--rx-delay": `${Math.min(i * 14, 700)}ms` } as React.CSSProperties}
                />
              ))}
            </g>
          )}
        </svg>

        {shown && hasSales && scrub !== null ? (
          <>
            {view === "area" ? (
              <>
                <span
                  className="pointer-events-none absolute top-0 w-px border-l border-dashed border-muted-foreground/60"
                  style={{ left: points[active].x, height: BASELINE }}
                />
                <span
                  className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary"
                  style={{ left: points[active].x, top: points[active].y }}
                />
              </>
            ) : null}
            <div
              className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-50 shadow-xl dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              style={{
                left: Math.min(W - 70, Math.max(70, points[active].x)),
                top: points[active].y + (tipBelow ? 12 : -10),
                transform: tipBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
              }}
            >
              <div className="text-[0.6875rem] text-slate-400">{shown.label}</div>
              <div className="text-sm font-bold tabular-nums text-emerald-400">{formatCurrency(shown.total)}</div>
              <div className="text-[0.6875rem] text-slate-300 dark:text-slate-400">{t("tipBills", { count: shown.count })}</div>
            </div>
          </>
        ) : null}

        {!hasSales ? (
          <div className="absolute inset-0 flex items-center justify-center text-center">
            <p className="text-sm text-muted-foreground">{t("revEmpty")}</p>
          </div>
        ) : null}
      </div>

      {prevLine || trimmed ? (
        <p className="-mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-muted-foreground">
          {prevLine ? (
            <span className="inline-flex items-center gap-1.5">
              <svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" /></svg>
              {t("revPrev", { days: range })}
            </span>
          ) : null}
          {trimmed ? <span>{t("revTrimmed")}</span> : null}
        </p>
      ) : null}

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
