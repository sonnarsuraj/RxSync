"use client";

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

function Card({ title, pill, tone, children, footer, onClick, href }: {
  title: string;
  pill: string;
  tone: Tone;
  children: React.ReactNode;
  footer: React.ReactNode;
  onClick?: () => void;
  href?: string;
}) {
  const className =
    "flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all";
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2 whitespace-nowrap min-w-0">
        <span className="truncate text-[0.8125rem] font-semibold text-muted-foreground">{title}</span>
        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[0.6875rem] font-bold", pillTone[tone])}>{pill}</span>
      </div>
      {children}
      <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">{footer}</div>
    </>
  );
  if (href) return <Link href={href} className={cn(className, "hover:border-foreground/20 hover:shadow-[0_8px_20px_-3px_rgba(15,23,42,0.08)]")}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(className, "hover:border-foreground/20 hover:shadow-[0_8px_20px_-3px_rgba(15,23,42,0.08)]")}>{inner}</button>;
  return <div className={className}>{inner}</div>;
}

/** Four equal headline cards: sales (with a 7-day sparkline), stock, expiry/return window, and udhaar. */
export function KpiRibbon({
  totalSales,
  billCount,
  changePct,
  last7,
  lowStockCount,
  expiring30,
  returnWindowCount,
  udhaarTotal,
  udhaarAccounts,
}: {
  totalSales: number;
  billCount: number;
  changePct: number | null;
  /** Daily totals for the last 7 days, oldest first. */
  last7: number[];
  lowStockCount: number;
  expiring30: number;
  /** Batches 31-90 days from expiry. */
  returnWindowCount: number;
  udhaarTotal: number;
  udhaarAccounts: number;
}) {
  const t = useTranslations("DashboardDesktop");
  const { setTab } = useHubTab();
  const [ref, inView] = useInView<HTMLElement>(0.2);
  const jump = (tab: HubTab) => () => {
    setTab(tab);
    document.getElementById("desktop-ops-hub")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const salesPill =
    changePct === null ? t("noYesterday") : changePct >= 0 ? t("vsYesterdayUp", { pct: changePct }) : t("vsYesterdayDown", { pct: Math.abs(changePct) });
  const spark = sparklinePoints(last7, 80, 30);

  return (
    <section ref={ref} className="grid grid-cols-2 gap-4 @[60rem]:grid-cols-4 @[60rem]:gap-[18px] [&>*]:min-w-0">
      <Card
        title={t("kpiSales")}
        pill={salesPill}
        tone={changePct === null ? "neutral" : changePct >= 0 ? "good" : "warn"}
        href="/dashboard/daily-collection"
        footer={
          <>
            <span className="truncate">{t("kpiSalesSub")}</span>
            <strong className="shrink-0 font-semibold text-foreground">{t("billsCount", { count: billCount })}</strong>
          </>
        }
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">{formatCurrency(totalSales)}</span>
          {spark ? (
            <svg className="h-7 w-[72px] shrink-0 text-primary" viewBox="0 0 80 30" fill="none" aria-hidden>
              <polyline points={spark} pathLength={1} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn("rx-line", inView && "rx-play")} />
            </svg>
          ) : null}
        </div>
      </Card>

      <Card
        title={t("kpiStock")}
        pill={lowStockCount > 0 ? t("statusReorder") : t("statusAllStocked")}
        tone={lowStockCount > 0 ? "warn" : "good"}
        onClick={lowStockCount > 0 ? jump("lowStock") : undefined}
        footer={
          <>
            <span className="truncate">{t("kpiStockSub")}</span>
            {lowStockCount > 0 ? <strong className="shrink-0 font-semibold text-primary">{t("openList")}</strong> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">{lowStockCount}</span>
      </Card>

      <Card
        title={t("kpiExpiry")}
        pill={expiring30 > 0 ? t("statusActNow") : t("statusSafe30")}
        tone={expiring30 > 0 ? "bad" : "good"}
        // Batches already inside 30 days need action now, so open the full expiry report; otherwise the card leads to the
        // 31-90 day return window in the Operations Hub.
        href={expiring30 > 0 ? "/dashboard/reports?tab=expiring" : undefined}
        onClick={expiring30 === 0 && returnWindowCount > 0 ? jump("returns") : undefined}
        footer={
          <>
            <span className="truncate">{t("kpiExpirySub", { count: returnWindowCount })}</span>
            {expiring30 > 0 || returnWindowCount > 0 ? <strong className="shrink-0 font-semibold text-primary">{t("openList")}</strong> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">
          {expiring30}
          <span className="ml-1.5 text-sm font-medium text-muted-foreground">{t("kpiExpiryUnit")}</span>
        </span>
      </Card>

      <Card
        title={t("kpiUdhaar")}
        pill={t("accounts", { count: udhaarAccounts })}
        tone={udhaarAccounts > 0 ? "warn" : "good"}
        href="/dashboard/outstanding"
        footer={
          <>
            <span className="truncate">{t("kpiUdhaarSub")}</span>
            {udhaarAccounts > 0 ? <strong className="shrink-0 font-semibold text-primary">{t("collect")}</strong> : null}
          </>
        }
      >
        <span className="font-heading text-[1.7rem] font-extrabold leading-none tracking-tight tabular-nums">{formatCurrency(udhaarTotal)}</span>
      </Card>
    </section>
  );
}
