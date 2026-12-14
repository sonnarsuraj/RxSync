"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, Check, MonitorDown, Receipt } from "lucide-react";
import { toast } from "sonner";
import { resolveDesktopRefusedBill, resolveSaleStockIssue } from "@/lib/actions/desktop-stock-issues";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type OfflineStockIssueItem = {
  id: number;
  saleId: number;
  saleNumber: string;
  medicineName: string;
  batchNo: string;
  shortQty: number;
};

export type OfflineRefusedBillItem = {
  id: number;
  invoiceNo: string;
  soldAt: string;
  payable: number;
  reason: string;
};

export type OfflineComputerItem = {
  id: string;
  deviceNo: number;
  name: string;
  pending: number;
  lastSeenAt: string;
};

const whenIST = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

const rowClass =
  "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-card px-3 py-2 text-xs dark:border-amber-900/50";

/** "From your shop computers: please check" — everything the Windows app needs the owner to look at. */
export function OfflineStockIssuesCard({
  items,
  refused = [],
  computers = [],
}: {
  items: OfflineStockIssueItem[];
  refused?: OfflineRefusedBillItem[];
  computers?: OfflineComputerItem[];
}) {
  const t = useTranslations("Desktop");
  const [doneStock, setDoneStock] = useState<number[]>([]);
  const [doneRefused, setDoneRefused] = useState<number[]>([]);
  const [isPending, startTransition] = useTransition();

  const stock = items.filter((i) => !doneStock.includes(i.id));
  const refusedOpen = refused.filter((r) => !doneRefused.includes(r.id));
  if (stock.length === 0 && refusedOpen.length === 0 && computers.length === 0) return null;

  function resolveStock(id: number) {
    startTransition(async () => {
      const res = await resolveSaleStockIssue(id);
      if (res.error) return void toast.error(t("stockIssueResolveError"));
      setDoneStock((prev) => [...prev, id]);
      toast.success(t("stockIssueResolved"));
    });
  }

  function resolveRefused(id: number) {
    startTransition(async () => {
      const res = await resolveDesktopRefusedBill(id);
      if (res.error) return void toast.error(t("stockIssueResolveError"));
      setDoneRefused((prev) => [...prev, id]);
      toast.success(t("stockIssueResolved"));
    });
  }

  return (
    <Card className="border-amber-300/70 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          <CardTitle className="text-sm font-bold text-amber-950 dark:text-amber-100">{t("attentionTitle")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {refusedOpen.length > 0 ? (
          <section className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100">
              <Receipt className="h-3.5 w-3.5" /> {t("refusedTitle")}
            </p>
            <CardDescription className="text-xs text-amber-900/80 dark:text-amber-200/80">{t("refusedHelp")}</CardDescription>
            {refusedOpen.map((r) => (
              <div key={r.id} className={rowClass}>
                <div className="min-w-0">
                  <span className="font-semibold text-foreground">{r.invoiceNo}</span> · ₹{r.payable.toFixed(2)} · {whenIST(r.soldAt)}
                  <div className="text-amber-800 dark:text-amber-300">{t("refusedReason", { reason: r.reason })}</div>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => resolveRefused(r.id)} className="h-7 gap-1 px-2.5 text-xs">
                  <Check className="h-3.5 w-3.5" />
                  {t("markDone")}
                </Button>
              </div>
            ))}
          </section>
        ) : null}

        {stock.length > 0 ? (
          <section className="space-y-2">
            <p className="text-xs font-semibold text-amber-950 dark:text-amber-100">{t("stockIssuesTitle")}</p>
            <CardDescription className="text-xs text-amber-900/80 dark:text-amber-200/80">{t("stockIssuesSubtitle")}</CardDescription>
            {stock.map((item) => (
              <div key={item.id} className={rowClass}>
                <div className="min-w-0">
                  <Link href={`/dashboard/sales/${item.saleId}/invoice`} className="font-semibold text-foreground underline underline-offset-2">
                    {item.saleNumber}
                  </Link>{" "}
                  · <span className="font-medium">{item.medicineName}</span> ({item.batchNo}) ·{" "}
                  <span className="font-semibold text-amber-800 dark:text-amber-300">{t("stockIssueShortQty", { qty: item.shortQty })}</span>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => resolveStock(item.id)} className="h-7 gap-1 px-2.5 text-xs">
                  <Check className="h-3.5 w-3.5" />
                  {t("stockIssueMarkFixed")}
                </Button>
              </div>
            ))}
          </section>
        ) : null}

        {computers.length > 0 ? (
          <section className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100">
              <MonitorDown className="h-3.5 w-3.5" /> {t("computersTitle")}
            </p>
            {computers.map((c) => (
              <div key={c.id} className={rowClass}>
                <span className="text-foreground">{t("computerWaiting", { name: c.name, no: c.deviceNo, count: c.pending })}</span>
                <span className="text-muted-foreground">{t("computerLastSeen", { when: whenIST(c.lastSeenAt) })}</span>
              </div>
            ))}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
