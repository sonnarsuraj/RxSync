"use client";

import { useState } from "react";
import { Printer, MessageCircle, Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { generateReceiptPdfBlob } from "@/lib/receipt-pdf";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";
import {
  formatVoucherDate,
  getDayName,
  formatVoucherNumber,
  getIndianFinancialYearPeriod,
} from "@/lib/receipt-utils";

type Step = "choice" | "generating" | "share";

const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7;

function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaData = (navigator as { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === "boolean") return uaData.mobile;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function PaymentReceiptDialog({
  customerId,
  customerName,
  customerPhone,
  transactionId,
  amount,
  date,
  note,
  balanceAfter,
  trigger,
  defaultOpen = false,
  onOpenChangeAction,
}: {
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  transactionId: number;
  amount: number;
  date?: string | Date;
  note?: string | null;
  balanceAfter?: number;
  trigger?: React.ReactElement;
  defaultOpen?: boolean;
  onOpenChangeAction?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [step, setStep] = useState<Step>("choice");
  const [phone, setPhone] = useState(customerPhone ?? "");
  const [message, setMessage] = useState("");
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);

  const receiptUrl = `/dashboard/customers/${customerId}/receipt/${transactionId}`;
  const txDate = date ? new Date(date) : new Date();
  const voucherNo = formatVoucherNumber(transactionId, txDate);
  const formattedDate = formatVoucherDate(txDate);
  const dayName = getDayName(txDate);
  const fyPeriod = getIndianFinancialYearPeriod(txDate);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (onOpenChangeAction) onOpenChangeAction(next);
    if (next) {
      setStep("choice");
      setPhone(customerPhone ?? "");
      setPdfBlob(null);
    }
  };

  const handlePrint = () => {
    window.open(receiptUrl, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const handleGeneratePdf = async () => {
    setStep("generating");
    try {
      const blob = await generateReceiptPdfBlob(customerId, transactionId);
      setPdfBlob(blob);

      const file = new File([blob], `Receipt-${voucherNo}.pdf`, {
        type: "application/pdf",
      });

      if (
        isMobileDevice() &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: `Payment Receipt #${voucherNo}`,
            text: `Payment Receipt #${voucherNo} — ₹${amount.toFixed(2)}`,
          });
          setOpen(false);
          return;
        } catch (shareError) {
          if (shareError instanceof Error && shareError.name === "AbortError") {
            setStep("choice");
            return;
          }
        }
      }

      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      const { data: profile } = await supabase
        .from("profiles")
        .select("store_id")
        .eq("id", user.id)
        .single();
      if (!profile?.store_id) throw new Error("Store not found");

      const path = `${profile.store_id}/receipt-${transactionId}-${Date.now()}.pdf`;
      const { error: uploadError } = await supabase.storage
        .from("invoice-pdfs")
        .upload(path, blob, { contentType: "application/pdf", upsert: false });

      if (uploadError) {
        // If storage upload fails, fallback to direct text share
        console.warn("Storage upload failed, falling back to WhatsApp text:", uploadError);
        const balText =
          typeof balanceAfter === "number"
            ? balanceAfter > 0
              ? `\nRemaining Due: ₹${balanceAfter.toFixed(2)}`
              : `\nAdvance / Cleared: ₹${Math.abs(balanceAfter).toFixed(2)}`
            : "";
        setMessage(
          `Hello ${customerName},\nThank you for your payment of ₹${amount.toFixed(2)} on ${formattedDate}.\nReceipt Voucher No: ${voucherNo}${balText}\n\nThank you for doing business with us!`,
        );
        setStep("share");
        return;
      }

      const { data: signed, error: signError } = await supabase.storage
        .from("invoice-pdfs")
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

      if (signError || !signed) throw signError ?? new Error("Could not create a share link");

      const balText =
        typeof balanceAfter === "number"
          ? balanceAfter > 0
            ? `\nRemaining Due: ₹${balanceAfter.toFixed(2)}`
            : `\nAdvance / Cleared: ₹${Math.abs(balanceAfter).toFixed(2)}`
          : "";

      setMessage(
        `Hello ${customerName},\nThank you for your payment of ₹${amount.toFixed(2)} on ${formattedDate}.\nReceipt Voucher No: ${voucherNo}${balText}\n\nView / Download Receipt Voucher PDF: ${signed.signedUrl}\n\nThank you!`,
      );
      setStep("share");
    } catch (e) {
      console.error("Receipt PDF share failed:", e);
      toast.error("Couldn't generate PDF. Opening print preview instead.");
      window.open(receiptUrl, "_blank", "noopener,noreferrer");
      setStep("choice");
    }
  };

  const handleDownloadPdfDirect = async () => {
    setStep("generating");
    try {
      const blob = await generateReceiptPdfBlob(customerId, transactionId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Receipt-${voucherNo}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Receipt PDF downloaded");
      setOpen(false);
    } catch (e) {
      console.error("Download failed:", e);
      toast.error("Failed to download PDF. Try printing.");
      setStep("choice");
    }
  };

  const shareUrl = buildWhatsAppShareUrl(phone, message);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? (
        <DialogTrigger render={trigger} />
      ) : (
        <DialogTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              title="Print / Share Receipt Voucher"
            >
              <FileText className="h-4 w-4" />
            </Button>
          }
        />
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        {step === "choice" && (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                <FileText className="h-5 w-5" /> Receipt Voucher &bull; जमा पावती
              </DialogTitle>
              <DialogDescription>
                Payment receipt for <span className="font-semibold text-foreground">{customerName}</span>
              </DialogDescription>
            </DialogHeader>

            {/* Quick Preview Card */}
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-xs font-mono">
              <div className="flex justify-between border-b border-primary/20 pb-2 mb-2 font-bold text-foreground">
                <span>VOUCHER: {voucherNo}</span>
                <span>{formattedDate} ({dayName.slice(0, 3)})</span>
              </div>
              <div className="space-y-1 text-muted-foreground">
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-semibold text-foreground">{customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Period:</span>
                  <span>{fyPeriod}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-dashed border-primary/20">
                  <span>Credit / Received:</span>
                  <span>{formatCurrency(amount)}</span>
                </div>
                {typeof balanceAfter === "number" && (
                  <div className="flex justify-between text-[11px] pt-1">
                    <span>Closing Balance:</span>
                    <span className="font-semibold text-foreground">{formatCurrency(balanceAfter)}</span>
                  </div>
                )}
                {note && (
                  <div className="pt-1 text-[11px] truncate">
                    <span>Note: {note}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 pt-2">
              <Button
                variant="outline"
                className="flex items-center justify-center gap-2 h-11"
                onClick={handlePrint}
              >
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </Button>
              <Button
                variant="outline"
                className="flex items-center justify-center gap-2 h-11"
                onClick={handleDownloadPdfDirect}
              >
                <Download className="h-4 w-4" />
                <span>PDF</span>
              </Button>
              <Button
                className="flex items-center justify-center gap-2 h-11 bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={handleGeneratePdf}
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </Button>
            </div>
          </div>
        )}

        {step === "generating" && (
          <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Generating Receipt Voucher PDF...</p>
            <p className="text-xs text-muted-foreground">Preparing formatting and share link</p>
          </div>
        )}

        {step === "share" && (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Share Receipt on WhatsApp</DialogTitle>
              <DialogDescription>
                Send the receipt voucher PDF link directly to {customerName}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-muted-foreground">Mobile Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-muted-foreground">Message Preview</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                className="w-full rounded-md border border-input bg-transparent p-2.5 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" onClick={() => setStep("choice")}>
                Back
              </Button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" /> Open WhatsApp
              </a>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
