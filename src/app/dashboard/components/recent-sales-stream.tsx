"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, MessageCircle, Printer, Repeat, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { QuickRecordPaymentDialog } from "@/app/dashboard/customers/quick-record-payment-dialog";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import type { PartyOption } from "@/components/party-search-list";
import type { ActivityRow } from "@/components/dashboard/dashboard-activity-stream";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

const modeClass: Record<ActivityRow["mode"], string> = {
  upi: "border-chart-2/25 bg-chart-2/10 text-chart-2",
  cash: "border-primary/25 bg-primary/10 text-primary",
  card: "border-border bg-muted text-muted-foreground",
  credit: "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
};

const actionBtn =
  "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2.5 text-xs font-semibold transition-colors hover:bg-muted";
const iconBtn = "inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-muted";

/** The latest bills as a table, each row with the next things a counter does: send it, print it, or collect on it. */
export function RecentSalesStream({ rows, storeName }: { rows: ActivityRow[]; storeName: string }) {
  const t = useTranslations("DashboardDesktop");
  const th = useTranslations("DashboardHome");
  const router = useRouter();
  const [shareId, setShareId] = useState<number | null>(null);
  const [settleParty, setSettleParty] = useState<PartyOption | null>(null);
  const shareRow = rows.find((r) => r.id === shareId) ?? null;

  const modeLabel = (mode: ActivityRow["mode"]) => ({ upi: th("tagUpi"), cash: th("tagCash"), card: th("tagCard"), credit: th("tagCredit") })[mode];

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <h3 className="font-heading text-base font-bold tracking-tight">{th("recentSales")}</h3>
        <Link href="/dashboard/reports?tab=invoices" className="whitespace-nowrap text-xs font-semibold text-primary hover:underline">
          {t("viewAllSales")}
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
          {th("noSales")}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted text-left text-[0.6875rem] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-2 font-bold">{t("colCustomer")}</th>
                <th className="px-3 py-2 font-bold">{t("colMode")}</th>
                <th className="px-3 py-2 text-right font-bold">{t("colAmount")}</th>
                <th className="px-5 py-2 text-right font-bold">{t("colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const owes = row.customerId !== null && row.customerBalance > 0;
                const canRemind = owes && !!row.phone && isPlausiblePhone(row.phone);
                return (
                  <tr key={row.id} className="border-t border-border transition-colors hover:bg-muted/50">
                    <td className="max-w-[260px] px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        {row.customerId ? (
                          <Link href={`/dashboard/customers/${row.customerId}`} className="truncate font-semibold hover:text-primary hover:underline">
                            {row.customerName ?? th("walkIn")}
                          </Link>
                        ) : (
                          <span className="truncate font-semibold">{row.customerName ?? th("walkIn")}</span>
                        )}
                        {row.customerId && row.customerBalance > 0 ? (
                          <span className="shrink-0 rounded border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-1 text-[0.625rem] font-bold text-amber-800 dark:text-amber-300">{t("khata")}</span>
                        ) : null}
                        {row.rx ? (
                          <span title={th("rxTitle")} className="shrink-0 rounded bg-amber-100 dark:bg-amber-400/15 px-1.5 py-px text-[0.625rem] font-semibold text-amber-800 dark:text-amber-300">
                            {th("rxTag")}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                        {row.dateLabel} · {row.due > 0 ? th("dueAmount", { amount: formatCurrency(row.due) }) : th("billNo", { no: row.saleNumber })}
                      </p>
                      {row.itemsText ? (
                        <p className="mt-0.5 truncate text-[0.6875rem] text-muted-foreground">{row.itemsText}</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.6875rem] font-bold", modeClass[row.mode])}>
                        {modeLabel(row.mode)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Link href={`/dashboard/sales/${row.id}/invoice`} target="_blank" className="whitespace-nowrap font-bold tabular-nums hover:underline">
                        {formatCurrency(row.total)}
                      </Link>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {owes ? (
                          <button
                            type="button"
                            className={cn(actionBtn, "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15")}
                            onClick={() =>
                              setSettleParty({ id: row.customerId as number, name: row.customerName ?? "", phone: row.phone, balance: row.customerBalance })
                            }
                          >
                            <Wallet className="size-3.5" strokeWidth={1.75} />
                            {th("actSettle")}
                          </button>
                        ) : null}
                        {canRemind ? (
                          <a
                            className={actionBtn}
                            target="_blank"
                            rel="noopener noreferrer"
                            href={buildWhatsAppShareUrl(
                              row.phone as string,
                              th("reminderMsg", { name: row.customerName ?? "", amount: formatCurrency(row.customerBalance), store: storeName }),
                            )}
                          >
                            {th("actReminder")}
                          </a>
                        ) : null}
                        {owes && row.customerId ? (
                          <Link href={`/dashboard/customers/${row.customerId}`} className={iconBtn} title={t("actLedger")} aria-label={t("actLedger")}>
                            <BookOpen className="size-3.5" strokeWidth={1.75} />
                          </Link>
                        ) : null}
                        <button type="button" className={iconBtn} title={th("actWhatsApp")} aria-label={th("actWhatsApp")} onClick={() => setShareId(row.id)}>
                          <MessageCircle className="size-3.5 text-[#25D366]" strokeWidth={1.75} />
                        </button>
                        <Link href={`/dashboard/billing?repeat=${row.id}`} className={iconBtn} title={th("actRepeat")} aria-label={th("actRepeat")}>
                          <Repeat className="size-3.5" strokeWidth={1.75} />
                        </Link>
                        <Link href={`/dashboard/sales/${row.id}/invoice`} target="_blank" className={iconBtn} title={t("actPrint")} aria-label={t("actPrint")}>
                          <Printer className="size-3.5" strokeWidth={1.75} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {shareRow ? (
        <InvoiceShareDialog
          key={shareRow.id}
          saleId={shareRow.id}
          billNo={shareRow.saleNumber}
          customerName={shareRow.customerName ?? th("walkIn")}
          customerPhone={shareRow.phone}
          total={shareRow.total}
          saleDateLabel={shareRow.dateLabel}
          label={th("actWhatsApp")}
          open
          onOpenChange={(next) => {
            if (!next) setShareId(null);
          }}
        />
      ) : null}

      <QuickRecordPaymentDialog
        open={settleParty !== null}
        initialParty={settleParty}
        onOpenChange={(next) => {
          if (!next) {
            setSettleParty(null);
            router.refresh(); // the udhaar total and the bill's due amount have changed
          }
        }}
      />
    </section>
  );
}
