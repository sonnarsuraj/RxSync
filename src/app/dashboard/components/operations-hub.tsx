"use client";

import { type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useHubTab, type HubTab } from "./hub-tab-context";

export type HubLowItem = { medicineId: number; name: string; unit: string | null; qty: number; reorder: number };
export type HubReturnItem = { batchId: number; name: string; batchNo: string | null; days: number; qty: number };

/**
 * Three day-to-day stock jobs in one tabbed card: what to reorder, who is due a refill nudge, and which batches are
 * still inside the distributor return window. The refills tab arrives as a slot because it loads after the page.
 */
export function OperationsHub({
  canEdit,
  lowStockCount,
  lowItems,
  returnWindowCount,
  returnItems,
  refillsPanel,
}: {
  canEdit: boolean;
  lowStockCount: number;
  lowItems: HubLowItem[];
  returnWindowCount: number;
  returnItems: HubReturnItem[];
  refillsPanel: ReactNode;
}) {
  const t = useTranslations("DashboardDesktop");
  const { tab, setTab } = useHubTab();

  const tabs: { key: HubTab; label: string; count?: number }[] = [
    { key: "lowStock", label: t("tabLow"), count: lowStockCount },
    { key: "refills", label: t("tabRefills") },
    { key: "returns", label: t("tabReturns"), count: returnWindowCount },
  ];

  return (
    <section id="desktop-ops-hub" className="flex h-full scroll-mt-20 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="border-b border-border px-5 pt-3.5">
        <h3 className="font-heading text-base font-bold tracking-tight">{t("hubTitle")}</h3>
        <div
          className="-mb-px mt-2 flex gap-1 overflow-x-auto"
          role="tablist"
          aria-label={t("hubTitle")}
          onKeyDown={(e) => {
            const keys = tabs.map((x) => x.key);
            const i = keys.indexOf(tab);
            const next = e.key === "ArrowRight" ? (i + 1) % keys.length : e.key === "ArrowLeft" ? (i - 1 + keys.length) % keys.length : e.key === "Home" ? 0 : e.key === "End" ? keys.length - 1 : -1;
            if (next < 0) return;
            e.preventDefault();
            setTab(keys[next]);
            document.getElementById(`hub-tab-${keys[next]}`)?.focus();
          }}
        >
          {tabs.map((item) => {
            const selected = tab === item.key;
            return (
              <button
                key={item.key}
                id={`hub-tab-${item.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                aria-controls={`hub-panel-${item.key}`}
                onClick={() => setTab(item.key)}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[0.8125rem] font-semibold transition-colors",
                  selected ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                {item.count ? (
                  <span className={cn("rounded-full px-1.5 py-px text-[0.6875rem] font-bold tabular-nums", selected ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div id="hub-panel-lowStock" role="tabpanel" aria-labelledby="hub-tab-lowStock" hidden={tab !== "lowStock"} className={cn(tab === "lowStock" && "flex flex-1 flex-col")}>
        {lowItems.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
            {t("lowEmpty")}
          </div>
        ) : (
          <>
            <ul>
              {lowItems.map((item) => (
                <li key={item.medicineId} className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 first:border-t-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("lowLine", { qty: item.qty, unit: item.unit ?? "", reorder: item.reorder })}
                    </p>
                  </div>
                  {canEdit ? (
                    <Button size="sm" variant="outline" render={<Link href={`/dashboard/purchases/new?medicineId=${item.medicineId}`} />} nativeButton={false}>
                      {t("restock")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="border-t border-border px-5 py-3">
              <Link href="/dashboard/reports?tab=lowStock" className="text-xs font-semibold text-primary hover:underline">
                {t("openReorder", { count: lowStockCount })}
              </Link>
            </div>
          </>
        )}
      </div>

      <div id="hub-panel-refills" role="tabpanel" aria-labelledby="hub-tab-refills" hidden={tab !== "refills"} className={cn(tab === "refills" && "flex flex-1 flex-col")}>
        {refillsPanel}
      </div>

      <div id="hub-panel-returns" role="tabpanel" aria-labelledby="hub-tab-returns" hidden={tab !== "returns"} className={cn(tab === "returns" && "flex flex-1 flex-col")}>
        <p className="border-b border-border bg-muted/50 px-5 py-2.5 text-xs text-muted-foreground">{t("returnsIntro")}</p>
        {returnItems.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
            {t("returnsEmpty")}
          </div>
        ) : (
          <>
            <ul>
              {returnItems.map((item) => (
                <li key={item.batchId} className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 first:border-t-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("returnLine", { batch: item.batchNo ?? "—", qty: item.qty })}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-2 py-0.5 text-[0.6875rem] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                    {t("daysLeft", { days: item.days })}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-5 py-3">
              <Link href="/dashboard/reports?tab=expiring" className="text-xs font-semibold text-primary hover:underline">
                {t("openExpiry", { count: returnWindowCount })}
              </Link>
              {canEdit ? (
                <Link href="/dashboard/purchases" className="text-xs font-semibold text-primary hover:underline">
                  {t("openPurchases")}
                </Link>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
