"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency } from "@/lib/utils";
import { BottomSheet } from "./bottom-sheet";

export type LowStockItem = { medicineId: number; name: string; unit: string; qty: number; reorder: number };
export type ExpiringItem = { batchId: number; name: string; days: number };

type Props = {
  lowStockCount: number;
  lowItems: LowStockItem[];
  /** Batches expiring within 30 days. */
  expiring30: number;
  /** Batches expiring in the 31-60 day window. */
  nearExpiry: number;
  expiringItems: ExpiringItem[];
  udhaarTotal: number;
  udhaarAccounts: number;
  /** What the store owes its suppliers. */
  payableTotal: number;
  payableSuppliers: number;
  /** Expired batches still on the shelf (the red alert above): the expiry tile must not look calm. */
  expiredCount?: number;
};

const rupees = (n: number) => formatCurrency(n).replace(/\.00$/, "");

const cardClass =
  "flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-card p-3 text-left shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-colors hover:border-primary/40 active:scale-[0.98]";

/**
 * Low stock, near expiry, udhaar (owed to the store) and supplier payables (owed by it): four numbers, 2×2 on a phone or upright tablet
 * and one row from 1024px (narrower columns cut lakh amounts). The first two open a quick list.
 */
export function DashboardKpiDeck({ lowStockCount, lowItems, expiring30, nearExpiry, expiringItems, udhaarTotal, udhaarAccounts, payableTotal, payableSuppliers, expiredCount = 0 }: Props) {
  const t = useTranslations("DashboardHome");
  const [lowOpen, setLowOpen] = useState(false);
  const [expiryOpen, setExpiryOpen] = useState(false);

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <button type="button" onClick={() => setLowOpen(true)} className={cn(cardClass, lowStockCount > 0 && "border-amber-200 dark:border-amber-400/30")}>
        <span className="text-[0.6875rem] text-muted-foreground">{t("lowStock")}</span>
        <span className="text-xl font-semibold tabular-nums">{lowStockCount}</span>
        <span className={cn("truncate text-[0.6875rem]", lowStockCount > 0 ? "font-medium text-warning" : "text-muted-foreground")}>
          {lowStockCount > 0 ? t("reorderList", { count: lowStockCount }) : t("allStocked")}
        </span>
      </button>

      <button type="button" onClick={() => setExpiryOpen(true)} className={cn(cardClass, expiredCount > 0 ? "border-destructive/40" : expiring30 > 0 && "border-amber-200 dark:border-amber-400/30")}>
        <span className="truncate text-[0.6875rem] text-muted-foreground">{t("expiring30")}</span>
        <span className="text-xl font-semibold tabular-nums">{expiring30}</span>
        <span className={cn("truncate text-[0.6875rem]", expiredCount > 0 ? "font-medium text-destructive" : expiring30 > 0 ? "font-medium text-warning" : "text-muted-foreground")}>
          {expiredCount > 0 ? `${expiredCount} · ${t("expiredTag")}` : nearExpiry > 0 ? t("nearExpiry", { count: nearExpiry }) : t("noNearExpiry")}
        </span>
      </button>

      <Link href="/dashboard/outstanding" className={cardClass}>
        <span className="truncate text-[0.6875rem] text-muted-foreground">{t("udhaarCard")}</span>
        <span className="truncate text-xl lg:max-xl:text-lg font-semibold tabular-nums">{rupees(udhaarTotal)}</span>
        <span className="truncate text-[0.6875rem] text-muted-foreground">{t("accounts", { count: udhaarAccounts })}</span>
      </Link>

      <Link href="/dashboard/accounts/payables" className={cardClass}>
        <span className="truncate text-[0.6875rem] text-muted-foreground">{t("payablesCard")}</span>
        <span className="truncate text-xl lg:max-xl:text-lg font-semibold tabular-nums">{rupees(payableTotal)}</span>
        <span className={cn("truncate text-[0.6875rem]", payableSuppliers > 0 ? "text-muted-foreground" : "font-medium text-primary")}>
          {payableSuppliers > 0 ? t("payablesSuppliers", { count: payableSuppliers }) : t("payablesNone")}
        </span>
      </Link>

      <BottomSheet open={lowOpen} onOpenChange={setLowOpen} title={t("lowSheetTitle", { count: lowStockCount })} description={t("lowSheetIntro")}>
        {lowItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t("nothingLow")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lowItems.map((item) => (
              <li key={item.medicineId} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="truncate text-xs text-warning tabular-nums">
                    {t("onHandLine", { qty: item.qty, unit: item.unit, reorder: item.reorder })}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0 font-medium text-primary"
                  render={<Link href={`/dashboard/purchases/new?medicineId=${item.medicineId}`} />}
                  nativeButton={false}
                >
                  {t("restock")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {lowStockCount > 0 ? (
          <Button variant="outline" render={<Link href="/dashboard/reports?tab=lowStock" />} nativeButton={false}>
            {t("fullLowReport")}
          </Button>
        ) : null}
      </BottomSheet>

      <BottomSheet open={expiryOpen} onOpenChange={setExpiryOpen} title={t("expirySheetTitle")} description={t("expirySheetIntro")}>
        {expiringItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t("nothingExpiring")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {expiringItems.map((item) => (
              <li key={item.batchId} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5">
                <span className="min-w-0 truncate text-sm font-medium">{item.name}</span>
                <Badge variant={item.days < 0 ? "destructive" : "warning"} className="shrink-0 font-medium">
                  {item.days < 0 ? t("expiredTag") : t("daysLeftTag", { days: item.days })}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {expiring30 > 0 ? (
          <Button variant="outline" render={<Link href="/dashboard/reports?tab=expiring" />} nativeButton={false}>
            {t("fullExpiryReport")}
          </Button>
        ) : null}
      </BottomSheet>
    </div>
  );
}
