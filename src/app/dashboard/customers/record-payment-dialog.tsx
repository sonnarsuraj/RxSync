"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Printer, MessageCircle, Download, CheckCircle2, FileText } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTrigger, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PaymentFormFields } from "@/components/payment-form-fields";
import { recordPayment, type PaymentFormState } from "@/lib/actions/customers";
import { formatCurrency } from "@/lib/utils";
import { formatVoucherNumber, formatVoucherDate, getDayName, getIndianFinancialYearPeriod } from "@/lib/receipt-utils";
import { generateReceiptPdfBlob } from "@/lib/receipt-pdf";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

const initialState: PaymentFormState = {};

export function RecordPaymentDialog({
  customerId,
  customerName,
  customerPhone,
  currentBalance,
  trigger,
}: {
  customerId: number;
  customerName?: string;
  customerPhone?: string | null;
  currentBalance?: number;
  trigger: React.ReactElement;
}) {
  const t = useTranslations("Customers");
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const action = recordPayment.bind(null, customerId);
  const [state, formAction, pending] = useActionState(action, initialState);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setAmount("");
    }
  }

  const handlePrint = (txId: number) => {
    window.open(`/dashboard/customers/${customerId}/receipt/${txId}`, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const handleDownloadPdf = async (txId: number) => {
    setIsGeneratingPdf(true);
    try {
      const blob = await generateReceiptPdfBlob(customerId, txId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Receipt-RCP-${txId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Receipt PDF downloaded");
      setOpen(false);
    } catch (e) {
      console.error("PDF generation failed:", e);
      toast.info("Opening printable receipt view. Tap Share > Save as PDF / Save to Files on mobile.", { duration: 6000 });
      handlePrint(txId);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleWhatsApp = (txId: number, paidAmount: number) => {
    const today = new Date();
    const formattedDate = formatVoucherDate(today);
    const voucherNo = formatVoucherNumber(txId, today);
    const msg = `Hello ${customerName || "Customer"},\nThank you for your payment of ${formatCurrency(paidAmount)} on ${formattedDate}.\nReceipt Voucher No: ${voucherNo}.\n\nThank you for doing business with us!`;
    const shareUrl = buildWhatsAppShareUrl(customerPhone || "", msg);
    window.open(shareUrl, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const isSuccess = state.success && state.transactionId;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {isSuccess ? (
          <div className="flex flex-col gap-5 py-2">
            <DialogHeader className="text-center sm:text-left">
              <div className="mx-auto sm:mx-0 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400 mb-2">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <DialogTitle className="text-xl">Payment Recorded Successfully!</DialogTitle>
              <DialogDescription>
                Receipt voucher has been generated for {customerName ? <span className="font-semibold text-foreground">{customerName}</span> : "customer"}.
              </DialogDescription>
            </DialogHeader>

            {/* Voucher Card Summary */}
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-xs font-mono">
              <div className="flex justify-between border-b border-primary/20 pb-2 mb-2 font-bold text-foreground">
                <span>VOUCHER: {formatVoucherNumber(state.transactionId!, new Date())}</span>
                <span>{formatVoucherDate(new Date())}</span>
              </div>
              <div className="space-y-1.5 text-muted-foreground">
                {customerName && (
                  <div className="flex justify-between">
                    <span>Customer:</span>
                    <span className="font-semibold text-foreground">{customerName}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-dashed border-primary/20">
                  <span>Amount Received:</span>
                  <span>{formatCurrency(state.amount || 0)}</span>
                </div>
                {state.note && (
                  <div className="pt-1 text-[11px]">
                    <span>Narration: {state.note}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Print & Share Options */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button
                variant="outline"
                className="flex items-center justify-center gap-2 h-10"
                onClick={() => handlePrint(state.transactionId!)}
              >
                <Printer className="h-4 w-4" />
                <span>Print Slip</span>
              </Button>
              <Button
                variant="outline"
                className="flex items-center justify-center gap-2 h-10"
                disabled={isGeneratingPdf}
                onClick={() => handleDownloadPdf(state.transactionId!)}
              >
                <Download className="h-4 w-4" />
                <span>{isGeneratingPdf ? "Saving..." : "PDF"}</span>
              </Button>
              <Button
                className="flex items-center justify-center gap-2 h-10 bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => handleWhatsApp(state.transactionId!, state.amount || 0)}
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </Button>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="ghost"
                className="w-full sm:w-auto text-muted-foreground"
                onClick={() => handleOpenChange(false)}
              >
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <PaymentFormFields
            formKey={open ? "open" : "closed"}
            formAction={formAction}
            pending={pending}
            state={state}
            amount={amount}
            onAmountChange={setAmount}
            currentBalance={currentBalance}
            balanceLabel={t("creditBalance")}
            t={t}
            tCommon={tCommon}
            onCancel={() => handleOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
