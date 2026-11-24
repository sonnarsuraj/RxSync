"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { formatCurrency, cn } from "@/lib/utils";
import { sparklinePoints } from "@/lib/dashboard-desktop";
import { useInView } from "@/lib/use-in-view";
import { useHubTab, type HubTab } from "./hub-tab-context";

type Tone = "good" | "warn" | "bad" | "neutral";

const pillTone: Record<Tone, string> = {
  good: "border-primary/25 bg-primary/10 text-primary",
  warn: "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
  bad: "border-destructive/25 bg-destructive/10 text-destructive",
  neutral: "border-border bg-muted text-muted-foreground",
};

const dotTone: Record<Tone, React.ReactNode> = {
  good: <span className="mr-1.5 inline-block size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />,
  warn: <span className="mr-1.5 inline-block size-1.5 shrink-0 rounded-full bg-amber-500 animate-pulse" aria-hidden />,
  bad: <span className="mr-1.5 inline-block size-1.5 shrink-0 rounded-full bg-destructive animate-pulse" aria-hidden />,
  neutral: null,
};

function ActionLabel({ text }: { text: string }) {
  if (text.includes("→")) {
    const [label] = text.split("→");
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-primary">
        <span>{label.trim()}</span>
        <span className="inline-block transition-transform duration-200 group-hover:translate-x-1" aria-hidden>
          →
        </span>
      </span>
    );
  }
  return <strong className="shrink-0 font-semibold text-primary">{text}</strong>;
}

/**
 * Smooth counter with an ease-out cubic curve: counts up from 0 on entrance, then glides from the previous value to
 * the new one when the figure changes (the dashboard re-reads itself every few minutes; dropping to 0 and counting up
 * again each time would be jarring on a screen left open all day).
 */
function AnimatedNumber({
  value,
  format = (n) => String(Math.round(n)),
  duration = 900,
  inView = true,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  inView?: boolean;
}) {
  const [displayValue, setDisplayValue] = useState(value);
  // Where the next animation starts: 0 for the entrance, then the last value reached.
  const fromRef = useRef(0);

  useEffect(() => {
    if (!inView) return;

    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reduced-motion users skip the count-up and show the final value immediately
      setDisplayValue(value);
      fromRef.current = value;
      return;
    }

    if (value === fromRef.current) {
      setDisplayValue(value);
      return;
    }

    const startValue = fromRef.current;
    const targetValue = value;
    let startTime: number | null = null;
    let animId: number;

    const step = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = startValue + (targetValue - startValue) * ease;
      setDisplayValue(current);

      if (progress < 1) {
        animId = requestAnimationFrame(step);
      } else {
        setDisplayValue(targetValue);
        fromRef.current = targetValue;
      }
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [value, inView, duration]);

  return <>{format(displayValue)}</>;
}

function Card({
  title,
  pill,
  tone,
  children,
  footer,
  onClick,
  href,
  delayMs = 0,
  inView = true,
  span,
}: {
  title: string;
  pill: string;
  tone: Tone;
  children: React.ReactNode;
  footer: React.ReactNode;
  onClick?: () => void;
  href?: string;
  delayMs?: number;
  inView?: boolean;
  /** Extra grid classes (the sales card spans two columns until all five fit on one row). */
  span?: string;
}) {
  const isInteractive = Boolean(href || onClick);
  const className = cn(
    "group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all duration-300 ease-out",
    "rx-card",
    span,
    inView && "rx-play",
    isInteractive &&
      "hover:-translate-y-1 hover:border-foreground/20 hover:shadow-[0_12px_24px_-6px_rgba(15,23,42,0.08)] dark:hover:border-slate-700 dark:hover:shadow-[0_12px_24px_-6px_rgba(0,0,0,0.35)] active:scale-[0.99] active:translate-y-0 cursor-pointer"
  );
  const style = { "--rx-delay": `${delayMs}ms` } as React.CSSProperties;

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="line-clamp-2 min-w-0 text-[0.8125rem] leading-tight font-semibold text-muted-foreground transition-colors group-hover:text-foreground">
          {title}
        </span>
        <span
          className={cn(
            "inline-flex items-center shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.6875rem] font-bold transition-transform duration-200 group-hover:scale-105",
            pillTone[tone]
          )}
        >
          {dotTone[tone]}
          {pill}
        </span>
      </div>
      {children}
      <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        {footer}
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} style={style} className={className}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} style={style} className={className}>
        {inner}
      </button>
    );
  }
  return (
    <div style={style} className={className}>
      {inner}
    </div>
  );
}

/** Receivable vs payable as one bar: emerald = owed to the store, amber = the store owes. */
function MoneyBalanceBar({ owedToYou, youOwe, inView }: { owedToYou: number; youOwe: number; inView: boolean }) {
  const t = useTranslations("DashboardDesktop");
  const total = owedToYou + youOwe;
  if (!(total > 0)) return null;
  const inPct = Math.round((owedToYou / total) * 100);
  const net = Math.round((owedToYou - youOwe) * 100) / 100;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={t("balanceAria", { in: formatCurrency(owedToYou), out: formatCurrency(youOwe) })}
      >
        <span className={cn("rx-fade h-full bg-primary", inView && "rx-play")} style={{ width: `${inPct}%` }} />
        <span className={cn("rx-fade h-full bg-amber-400 dark:bg-amber-500", inView && "rx-play")} style={{ width: `${100 - inPct}%`, "--rx-delay": "120ms" } as React.CSSProperties} />
      </div>
      <span className={cn("text-[0.6875rem] font-medium tabular-nums", net >= 0 ? "text-primary" : "text-amber-700 dark:text-amber-300")}>
        {net >= 0 ? t("netToCollect", { amount: formatCurrency(net) }) : t("netToPay", { amount: formatCurrency(-net) })}
      </span>
    </div>
  );
}

/**
 * Five headline cards: sales (7-day sparkline + today's profit for cost roles), stock, expiry/return window, udhaar
 * (owed to the store) and supplier payables (owed by it, with the net balance). 2 columns on a narrow desktop, 3 from
 * ~44rem, all 5 in a row from ~72rem; the sales card spans 2 columns until the single row.
 */
export function KpiRibbon({
  totalSales,
  billCount,
  changePct,
  last7,
  profitSlot,
  lowStockCount,
  expiring30,
  returnWindowCount,
  udhaarTotal,
  udhaarAccounts,
  expiredCount = 0,
  payableTotal,
  payableSuppliers,
}: {
  totalSales: number;
  billCount: number;
  changePct: number | null;
  /** Daily totals for the last 7 days, oldest first. */
  last7: number[];
  /** Today's profit line (server-streamed); null for roles that may not see cost. */
  profitSlot?: React.ReactNode;
  lowStockCount: number;
  expiring30: number;
  /** Batches 31-90 days from expiry. */
  returnWindowCount: number;
  udhaarTotal: number;
  udhaarAccounts: number;
  /** Expired batches still on the shelf: the card must not say "safe" under the red alert. */
  expiredCount?: number;
  payableTotal: number;
  payableSuppliers: number;
}) {
  const t = useTranslations("DashboardDesktop");
  const th = useTranslations("DashboardHome");
  const { setTab } = useHubTab();
  const [ref, inView] = useInView<HTMLElement>(0.15);
  const jump = (tab: HubTab) => () => {
    setTab(tab);
    document.getElementById("desktop-ops-hub")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const salesPill =
    billCount === 0
      ? t("noBillsYet")
      : changePct === null
      ? t("noYesterday")
      : changePct >= 0
        ? t("vsYesterdayUp", { pct: changePct })
        : t("vsYesterdayDown", { pct: Math.abs(changePct) });

  const spark = sparklinePoints(last7, 80, 30);
  const pointsList = spark ? spark.trim().split(/\s+/) : [];
  const lastPair = pointsList.length > 0 ? pointsList[pointsList.length - 1].split(",") : null;
  const lastPoint =
    lastPair && lastPair.length === 2 && !isNaN(Number(lastPair[0])) && !isNaN(Number(lastPair[1]))
      ? { x: Number(lastPair[0]), y: Number(lastPair[1]) }
      : null;

  const formatCurrencySmooth = (target: number) => (current: number) => {
    if (Math.abs(current - target) < 0.5) return formatCurrency(target);
    return formatCurrency(Math.round(current));
  };

  return (
    <section ref={ref} className="grid grid-cols-2 gap-4 @[44rem]:grid-cols-3 @[72rem]:grid-cols-5 @[60rem]:gap-[18px] [&>*]:min-w-0">
      <Card
        title={t("kpiSales")}
        pill={salesPill}
        tone={billCount === 0 || changePct === null ? "neutral" : changePct >= 0 ? "good" : "warn"}
        href="/dashboard/daily-collection"
        delayMs={0}
        inView={inView}
        span="col-span-2 @[72rem]:col-span-1"
        footer={
          <>
            <span className="line-clamp-2 leading-snug">{t("kpiSalesSub")}</span>
            <strong className="shrink-0 font-semibold text-foreground">
              {t("billsCount", { count: billCount })}
            </strong>
          </>
        }
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
            <AnimatedNumber
              value={totalSales}
              inView={inView}
              format={formatCurrencySmooth(totalSales)}
            />
          </span>
          {spark ? (
            <div className="relative h-7 w-[72px] shrink-0">
              <svg className="size-full overflow-visible text-primary" viewBox="0 0 80 30" fill="none" aria-hidden>
                <polyline
                  points={spark}
                  pathLength={1}
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={cn("rx-line", inView && "rx-play")}
                  style={{ "--rx-draw-ms": "1200ms" } as React.CSSProperties}
                />
                {lastPoint ? (
                  <g className={cn("rx-fade", inView && "rx-play")} style={{ "--rx-delay": "900ms" } as React.CSSProperties}>
                    <circle cx={lastPoint.x} cy={lastPoint.y} r="4.5" className="fill-primary/30 rx-spark-halo" />
                    <circle cx={lastPoint.x} cy={lastPoint.y} r="2.75" className="fill-primary rx-spark-dot" />
                    <circle cx={lastPoint.x} cy={lastPoint.y} r="1.25" className="fill-card" />
                  </g>
                ) : null}
              </svg>
            </div>
          ) : null}
        </div>
        {profitSlot}
      </Card>

      <Card
        title={t("kpiStock")}
        pill={lowStockCount > 0 ? t("statusReorder") : t("statusAllStocked")}
        tone={lowStockCount > 0 ? "warn" : "good"}
        onClick={lowStockCount > 0 ? jump("lowStock") : undefined}
        delayMs={80}
        inView={inView}
        footer={
          <>
            <span className="line-clamp-2 leading-snug">{t("kpiStockSub")}</span>
            {lowStockCount > 0 ? <ActionLabel text={t("openList")} /> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
          <AnimatedNumber value={lowStockCount} inView={inView} />
        </span>
      </Card>

      <Card
        title={t("kpiExpiry")}
        pill={expiredCount > 0 ? th("expiredTag") : expiring30 > 0 ? t("statusActNow") : t("statusSafe30")}
        tone={expiredCount > 0 || expiring30 > 0 ? "bad" : "good"}
        href={expiredCount > 0 || expiring30 > 0 ? "/dashboard/reports?tab=expiring" : undefined}
        onClick={expiring30 === 0 && returnWindowCount > 0 ? jump("returns") : undefined}
        delayMs={160}
        inView={inView}
        footer={
          <>
            <span className="line-clamp-2 leading-snug">{t("kpiExpirySub", { count: returnWindowCount })}</span>
            {expiring30 > 0 || returnWindowCount > 0 ? <ActionLabel text={t("openList")} /> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
          <AnimatedNumber value={expiring30} inView={inView} />
          <span className="ml-1.5 text-sm font-medium text-muted-foreground">{t("kpiExpiryUnit")}</span>
        </span>
      </Card>

      <Card
        title={t("kpiUdhaar")}
        pill={t("accounts", { count: udhaarAccounts })}
        tone={udhaarAccounts > 0 ? "warn" : "good"}
        href="/dashboard/outstanding"
        delayMs={240}
        inView={inView}
        footer={
          <>
            <span className="line-clamp-2 leading-snug">{t("kpiUdhaarSub")}</span>
            {udhaarAccounts > 0 ? <ActionLabel text={t("collect")} /> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
          <AnimatedNumber
            value={udhaarTotal}
            inView={inView}
            format={formatCurrencySmooth(udhaarTotal)}
          />
        </span>
      </Card>

      <Card
        title={t("kpiPayables")}
        pill={payableSuppliers > 0 ? t("suppliersCount", { count: payableSuppliers }) : t("payablesClear")}
        tone={payableSuppliers > 0 ? "neutral" : "good"}
        href="/dashboard/accounts/payables"
        delayMs={320}
        inView={inView}
        footer={
          <>
            <span className="line-clamp-2 leading-snug">{t("kpiPayablesSub")}</span>
            {payableSuppliers > 0 ? <ActionLabel text={t("pay")} /> : null}
          </>
        }
      >
        <div className="flex flex-col gap-2.5">
          <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
            <AnimatedNumber value={payableTotal} inView={inView} format={formatCurrencySmooth(payableTotal)} />
          </span>
          <MoneyBalanceBar owedToYou={udhaarTotal} youOwe={payableTotal} inView={inView} />
        </div>
      </Card>
    </section>
  );
}
