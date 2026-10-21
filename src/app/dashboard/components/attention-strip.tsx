"use client";

import { type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { HubTabPill } from "./hub-tab-context";

/**
 * One calm amber line that says what needs doing today, with pills that jump to the matching Operations Hub tab.
 * Refills load after the rest of the page, so their text and pill arrive as slots and appear when ready.
 */
export function AttentionStrip({
  lowStockCount,
  expiring30,
  returnWindowCount,
  refillsText,
  refillsPill,
}: {
  lowStockCount: number;
  expiring30: number;
  returnWindowCount: number;
  refillsText: ReactNode;
  refillsPill: ReactNode;
}) {
  const t = useTranslations("DashboardDesktop");

  // Refills stream in later, so the strip can't know about them yet: with nothing low or expiring it stays hidden
  // (the KPI cards show the calm state) and refills are still one tab away in the Operations Hub. The return window
  // is only a pill: it is an opportunity, not a problem, so it never opens the strip on its own.
  if (lowStockCount === 0 && expiring30 === 0) return null;

  const parts: string[] = [];
  if (lowStockCount > 0) parts.push(t("lowStockText", { count: lowStockCount }));
  if (expiring30 > 0) parts.push(t("expiringText", { count: expiring30 }));

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
      <p className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
        <span className="mr-1 size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
        <strong className="font-semibold">{t("needsAttention")}</strong>
        <span>{parts.join(" • ")}</span>
        {refillsText}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {returnWindowCount > 0 ? <HubTabPill tab="returns">{t("pillReturns", { count: returnWindowCount })}</HubTabPill> : null}
        {refillsPill}
        {lowStockCount > 0 ? <HubTabPill tab="lowStock">{t("pillReorder", { count: lowStockCount })}</HubTabPill> : null}
      </div>
    </div>
  );
}
