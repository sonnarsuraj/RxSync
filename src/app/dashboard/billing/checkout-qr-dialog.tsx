"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { upiPayloadForBill } from "@/lib/upi";

// Big "scan to pay" QR at the billing counter, shown before the bill is
// saved: the customer scans, the cashier sees the payment land on their own
// phone/soundbox, types the UTR if they like, and completes the bill. RxSync
// can't see the bank, so "Payment received" is the cashier's confirmation.

export type CheckoutPaymentQr = {
  payload: string | null; // readable UPI code (amount can be filled in)
  signed: boolean;
  image: string | null; // cropped image fallback (no amount)
  vpa: string | null;
  payeeName: string | null;
};

export function CheckoutQrDialog({
  open,
  onOpenChange,
  qr,
  amount,
  reference,
  onReferenceChange,
  onConfirm,
  confirming,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  qr: CheckoutPaymentQr;
  amount: number;
  reference: string;
  onReferenceChange: (value: string) => void;
  onConfirm: () => void;
  confirming: boolean;
}) {
  const t = useTranslations("CheckoutQr");
  const [src, setSrc] = useState<string | null>(null);
  const amountInQr = Boolean(qr.payload) && !qr.signed && amount > 0;

  useEffect(() => {
    if (!open || !qr.payload) return;
    let alive = true;
    void import("qrcode").then((QR) =>
      QR.toDataURL(upiPayloadForBill({ payload: qr.payload as string, signed: qr.signed }, amount > 0 ? amount : null, "RxSync bill"), {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 320,
      }).then((url) => alive && setSrc(url)),
    );
    return () => {
      alive = false;
    };
  }, [open, qr.payload, qr.signed, amount]);

  const shown = qr.payload ? src : qr.image;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-center">{t("title", { amount: formatCurrency(amount) })}</DialogTitle>
          <DialogDescription className="text-center">{amountInQr ? t("amountFilled") : t("enterAmount")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-2">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="" className="h-64 w-64 rounded-xl border border-border bg-white object-contain p-2" />
          ) : (
            <div className="h-64 w-64 animate-pulse rounded-xl bg-muted" />
          )}
          {qr.payeeName ? <p className="text-sm font-semibold uppercase">{qr.payeeName}</p> : null}
          {qr.vpa ? <p className="text-xs text-muted-foreground">UPI: {qr.vpa}</p> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="checkout-utr">{t("reference")}</Label>
          <Input
            id="checkout-utr"
            value={reference}
            onChange={(e) => onReferenceChange(e.target.value.slice(0, 40))}
            placeholder={t("referencePlaceholder")}
            autoComplete="off"
          />
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={confirming}>
            {t("close")}
          </Button>
          <Button onClick={onConfirm} disabled={confirming} loading={confirming}>
            {t("received")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
