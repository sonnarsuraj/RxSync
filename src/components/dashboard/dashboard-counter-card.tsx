"use client";

import { useState, type ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatCurrency } from "@/lib/utils";
import { DashboardCashSettleSheet, type CashTallyInputs } from "./dashboard-cash-settle-sheet";

type Props = {
  storeId: number;
  totalSales: number;
  billCount: number;
  averageBill: number;
  cash: number;
  /** UPI + card: money that never touched the drawer. */
  online: number;
  upiBills: number;
  onCredit: number;
  /** Percent change vs yesterday, or null when yesterday had no sales. */
  changePct: number | null;
  /** Streams in after the card (owner/pharmacist only): the estimated margin chip. */
  marginSlot?: ReactNode;
  tally: Omit<CashTallyInputs, "cashSales">;
};

/** Today's counter in one card: the total, how it was collected, and a one-tap cash count. */
export function DashboardCounterCard({
  storeId,
  totalSales,
  billCount,
  averageBill,
  cash,
  online,
  upiBills,
  onCredit,
  changePct,
  marginSlot,
  tally,
}: Props) {
  const t = useTranslations("DashboardHome");
  const [tallyOpen, setTallyOpen] = useState(false);
  const hint = onCredit > 0 ? t("onCreditHint", { amount: formatCurrency(onCredit) }) : upiBills > 0 ? t("upiBillsHint", { count: upiBills }) : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05),0_6px_16px_-4px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-xs text-muted-foreground">{t("todayTotal")}</p>
          <p className="text-3xl font-semibold tabular-nums tracking-tight">{formatCurrency(totalSales)}</p>
        </div>
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          {changePct !== null ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums ${
                changePct >= 0 ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"
              }`}
            >
              {changePct >= 0 ? <TrendingUp className="h-3 w-3" strokeWidth={1.75} /> : <TrendingDown className="h-3 w-3" strokeWidth={1.75} />}
              {changePct >= 0 ? t("vsYesterdayUp", { pct: changePct }) : t("vsYesterdayDown", { pct: Math.abs(changePct) })}
            </span>
          ) : null}
          {marginSlot}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[0.6875rem] text-muted-foreground">{t("billsCount")}</span>
          <strong className="truncate text-sm font-semibold tabular-nums">{t("billsValue", { count: billCount })}</strong>
          <span className="truncate text-[0.6875rem] text-muted-foreground tabular-nums">{billCount > 0 ? t("avgBill", { amount: formatCurrency(averageBill) }) : " "}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[0.6875rem] text-muted-foreground">{t("cashCollected")}</span>
          <strong className="truncate text-sm font-semibold tabular-nums">{formatCurrency(cash)}</strong>
          <button type="button" onClick={() => setTallyOpen(true)} className="w-fit text-left text-[0.6875rem] font-medium text-primary hover:underline">
            {t("tallySettle")}
          </button>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[0.6875rem] text-muted-foreground">{t("upiOnline")}</span>
          <strong className="truncate text-sm font-semibold tabular-nums">{formatCurrency(online)}</strong>
          <span className="truncate text-[0.6875rem] text-muted-foreground tabular-nums">{hint ?? " "}</span>
        </div>
      </div>

      <DashboardCashSettleSheet open={tallyOpen} onOpenChange={setTallyOpen} storeId={storeId} inputs={{ cashSales: cash, ...tally }} />
    </section>
  );
}
