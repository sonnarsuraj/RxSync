"use client";

import { Check, MessageCircle, Plus, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { BottomSheet } from "@/components/dashboard/bottom-sheet";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

export type CompletedSale = {
  saleId: number;
  billNo: string;
  /** "12:44 PM", IST. */
  timeLabel: string;
  customerName: string | null;
  customerPhone: string | null;
  total: number;
  paid: number;
  paymentLabel: string;
  lines: { name: string; quantity: number }[];
};

/**
 * What the cashier sees right after a bill is saved: the bill number, a short receipt, and the three things that
 * happen next — send it on WhatsApp, print it, or start the next bill. The bill itself is already saved and the
 * counter already cleared when this opens.
 */
export function SaleSuccessSheet({
  sale,
  storeName,
  onOpenChange,
  onWhatsApp,
  onNext,
}: {
  sale: CompletedSale | null;
  storeName: string;
  onOpenChange: (open: boolean) => void;
  onWhatsApp: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("BillingPos");
  const shown = sale?.lines.slice(0, 6) ?? [];
  const more = (sale?.lines.length ?? 0) - shown.length;

  return (
    <BottomSheet open={sale !== null} onOpenChange={onOpenChange} title={t("successTitle")} description={sale ? `${t("billNo", { no: sale.billNo })} · ${sale.timeLabel}` : undefined}>
      {sale ? (
        <div className="flex flex-col gap-3">
          <div className="mx-auto -mt-1 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Check className="h-6 w-6" strokeWidth={2} />
          </div>

          <div className="rounded-xl border border-dashed border-border bg-background p-3 text-xs">
            {storeName ? <p className="text-center text-sm font-semibold uppercase tracking-wide">{storeName}</p> : null}
            <div className="mt-2 flex justify-between gap-3 text-muted-foreground">
              <span className="truncate">{t("patient", { name: sale.customerName ?? t("walkIn") })}</span>
              <span className="shrink-0">{sale.paymentLabel}</span>
            </div>
            <ul className="mt-2 flex flex-col gap-0.5 border-t border-dashed border-border pt-2">
              {shown.map((l, i) => (
                <li key={`${l.name}-${i}`} className="flex justify-between gap-3">
                  <span className="truncate">{l.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">× {l.quantity}</span>
                </li>
              ))}
              {more > 0 ? <li className="text-muted-foreground">{t("moreItems", { count: more })}</li> : null}
            </ul>
            <div className="mt-2 flex justify-between border-t border-dashed border-border pt-2 text-sm font-semibold">
              <span>{t("netCollection")}</span>
              <span className="tabular-nums">{formatCurrency(sale.total)}</span>
            </div>
            {sale.paid < sale.total ? (
              <p className="mt-1 text-right text-[0.6875rem] text-warning tabular-nums">{t("onUdhaar", { amount: formatCurrency(sale.total - sale.paid) })}</p>
            ) : null}
          </div>

          <Button type="button" className="h-12 gap-2 rounded-xl bg-[#25D366] text-sm font-semibold text-white hover:bg-[#128C7E]" onClick={onWhatsApp}>
            <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
            {t("whatsappBill")}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2 rounded-xl"
              onClick={() => window.open(`/dashboard/sales/${sale.saleId}/invoice/receipt`, "_blank", "noopener,noreferrer")}
            >
              <Printer className="h-4 w-4" strokeWidth={1.75} />
              {t("printReceipt")}
            </Button>
            <Button type="button" className="h-11 gap-2 rounded-xl" onClick={onNext}>
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              {t("nextBill")}
            </Button>
          </div>
          <button
            type="button"
            className="self-center text-xs text-muted-foreground underline-offset-2 hover:underline"
            onClick={() => window.open(`/dashboard/sales/${sale.saleId}/invoice`, "_blank", "noopener,noreferrer")}
          >
            {t("a4Invoice")}
          </button>
        </div>
      ) : null}
    </BottomSheet>
  );
}
