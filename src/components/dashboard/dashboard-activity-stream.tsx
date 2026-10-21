"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCircle, Repeat, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { QuickRecordPaymentDialog } from "@/app/dashboard/customers/quick-record-payment-dialog";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import type { PartyOption } from "@/components/party-search-list";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

export type ActivityRow = {
  id: number;
  saleNumber: string;
  /** Wall-clock time in IST, already formatted on the server. */
  timeLabel: string;
  /** Date + time, for the invoice share message. */
  dateLabel: string;
  total: number;
  /** Unpaid part of this bill (it went on the customer's udhaar). */
  due: number;
  mode: "cash" | "card" | "upi" | "credit";
  customerId: number | null;
  customerName: string | null;
  phone: string | null;
  /** The customer's whole udhaar balance right now. */
  customerBalance: number;
  itemsText: string;
  rx: boolean;
};

const tagClass: Record<ActivityRow["mode"], string> = {
  upi: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  cash: "bg-primary/10 text-primary",
  card: "bg-muted text-muted-foreground",
  credit: "bg-amber-100 dark:bg-amber-400/15 text-warning",
};

const microBtn =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-95";

/** The latest bills, each with the one-tap things a counter actually does next: send it, repeat it, collect on it. */
export function DashboardActivityStream({ rows, storeName }: { rows: ActivityRow[]; storeName: string }) {
  const t = useTranslations("DashboardHome");
  const router = useRouter();
  const [shareId, setShareId] = useState<number | null>(null);
  const [settleParty, setSettleParty] = useState<PartyOption | null>(null);
  const shareRow = rows.find((r) => r.id === shareId) ?? null;

  const modeLabel = (mode: ActivityRow["mode"]) =>
    ({ upi: t("tagUpi"), cash: t("tagCash"), card: t("tagCard"), credit: t("tagCredit") })[mode];

  return (
    <section className="rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{t("recentSales")}</h2>
        <Link href="/dashboard/reports?tab=invoices" className="text-xs font-medium text-primary hover:underline">
          {t("viewAll")}
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("noSales")}</p>
      ) : (
        <ul>
          {rows.map((row) => {
            const owes = row.customerId !== null && row.customerBalance > 0 && row.due > 0;
            const canRemind = owes && !!row.phone && isPlausiblePhone(row.phone);
            return (
              <li key={row.id} className="flex flex-col gap-2 border-t border-border px-4 py-3 first:border-t-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {row.customerId ? (
                        <Link href={`/dashboard/customers/${row.customerId}`} className="truncate text-sm font-medium hover:text-primary hover:underline">
                          {row.customerName ?? t("walkIn")}
                        </Link>
                      ) : (
                        <span className="truncate text-sm font-medium">{row.customerName ?? t("walkIn")}</span>
                      )}
                      {row.rx ? (
                        <span title={t("rxTitle")} className="shrink-0 rounded bg-amber-100 dark:bg-amber-400/15 px-1.5 py-px text-[0.625rem] font-semibold text-warning">
                          {t("rxTag")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[0.6875rem] text-muted-foreground">
                      <span className="tabular-nums">{row.timeLabel}</span>
                      <span aria-hidden>•</span>
                      <span className={cn("rounded px-1.5 py-px font-medium", tagClass[row.mode])}>{modeLabel(row.mode)}</span>
                      <span aria-hidden>•</span>
                      <span className="tabular-nums">{owes ? t("dueAmount", { amount: formatCurrency(row.due) }) : t("billNo", { no: row.saleNumber })}</span>
                    </div>
                    {row.itemsText ? <p className="mt-0.5 truncate text-[0.6875rem] text-muted-foreground">{row.itemsText}</p> : null}
                  </div>
                  <Link
                    href={`/dashboard/sales/${row.id}/invoice`}
                    target="_blank"
                    className="shrink-0 text-sm font-semibold tabular-nums hover:underline"
                  >
                    {formatCurrency(row.total)}
                  </Link>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {owes ? (
                    <button
                      type="button"
                      className={cn(microBtn, "border-primary/40 bg-primary/10 text-primary")}
                      onClick={() =>
                        setSettleParty({ id: row.customerId as number, name: row.customerName ?? "", phone: row.phone, balance: row.customerBalance })
                      }
                    >
                      <Wallet className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t("actSettle")}
                    </button>
                  ) : null}
                  <button type="button" className={microBtn} onClick={() => setShareId(row.id)}>
                    <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" strokeWidth={1.75} />
                    {t("actWhatsApp")}
                  </button>
                  {canRemind ? (
                    <a
                      className={microBtn}
                      target="_blank"
                      rel="noopener noreferrer"
                      href={buildWhatsAppShareUrl(
                        row.phone as string,
                        t("reminderMsg", { name: row.customerName ?? "", amount: formatCurrency(row.customerBalance), store: storeName }),
                      )}
                    >
                      {t("actReminder")}
                    </a>
                  ) : null}
                  <Link href={`/dashboard/billing?repeat=${row.id}`} className={microBtn}>
                    <Repeat className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t("actRepeat")}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {shareRow ? (
        <InvoiceShareDialog
          key={shareRow.id}
          saleId={shareRow.id}
          billNo={shareRow.saleNumber}
          customerName={shareRow.customerName ?? t("walkIn")}
          customerPhone={shareRow.phone}
          total={shareRow.total}
          saleDateLabel={shareRow.dateLabel}
          label={t("actWhatsApp")}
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
