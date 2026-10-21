"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Printer, MessageCircle, Download, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PaymentFormFields } from "@/components/payment-form-fields";
import { PartySearchList, type PartyOption } from "@/components/party-search-list";
import { recordPayment, getCustomersForPayment, type PaymentFormState } from "@/lib/actions/customers";
import { formatCurrency } from "@/lib/utils";
import { formatVoucherNumber, formatVoucherDate } from "@/lib/receipt-utils";
import { generateReceiptPdfBlob } from "@/lib/receipt-pdf";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

const initialState: PaymentFormState = {};

function CustomerPaymentStep({
  customerId,
  currentBalance,
  partyName,
  partyPhone,
  onDone,
  onBack,
}: {
  customerId: number;
  currentBalance: number;
  partyName: string;
  partyPhone?: string | null;
  onDone: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("Customers");
  const tCommon = useTranslations("Common");
  const [amount, setAmount] = useState("");
  const action = recordPayment.bind(null, customerId);
  const [state, formAction, pending] = useActionState(action, initialState);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const handlePrint = (txId: number) => {
    window.open(`/dashboard/customers/${customerId}/receipt/${txId}`, "_blank", "noopener,noreferrer");
    onDone();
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
      onDone();
    } catch (e) {
      console.error("PDF generation failed:", e);
      toast.error("Failed to generate PDF. Opening print preview.");
      handlePrint(txId);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleWhatsApp = (txId: number, paidAmount: number) => {
    const today = new Date();
    const formattedDate = formatVoucherDate(today);
    const voucherNo = formatVoucherNumber(txId, today);
    const msg = `Hello ${partyName},\nThank you for your payment of ${formatCurrency(paidAmount)} on ${formattedDate}.\nReceipt Voucher No: ${voucherNo}.\n\nThank you for doing business with us!`;
    const shareUrl = buildWhatsAppShareUrl(partyPhone || "", msg);
    window.open(shareUrl, "_blank", "noopener,noreferrer");
    onDone();
  };

  if (state.success && state.transactionId) {
    return (
      <div className="flex flex-col gap-5 py-2">
        <DialogHeader className="text-center sm:text-left">
          <div className="mx-auto sm:mx-0 flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success mb-2">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <DialogTitle className="text-xl">Payment Recorded Successfully!</DialogTitle>
          <DialogDescription>
            Receipt voucher generated for <span className="font-semibold text-foreground">{partyName}</span>.
          </DialogDescription>
        </DialogHeader>

        {/* Voucher Card Summary */}
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-xs font-mono">
          <div className="flex justify-between border-b border-primary/20 pb-2 mb-2 font-bold text-foreground">
            <span>VOUCHER: {formatVoucherNumber(state.transactionId, new Date())}</span>
            <span>{formatVoucherDate(new Date())}</span>
          </div>
          <div className="space-y-1.5 text-muted-foreground">
            <div className="flex justify-between">
              <span>Customer:</span>
              <span className="font-semibold text-foreground">{partyName}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-success pt-1 border-t border-dashed border-primary/20">
              <span>Amount Received:</span>
              <span>{formatCurrency(state.amount || 0)}</span>
            </div>
            {state.note && (
              <div className="pt-1 text-[0.6875rem]">
                <span>Narration: {state.note}</span>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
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
          <Button type="button" variant="ghost" className="w-full sm:w-auto text-muted-foreground" onClick={onDone}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <PaymentFormFields
      formKey="quick-payment-form"
      formAction={formAction}
      pending={pending}
      state={state}
      amount={amount}
      onAmountChange={setAmount}
      currentBalance={currentBalance}
      balanceLabel={t("creditBalance")}
      t={t}
      tCommon={tCommon}
      onCancel={onDone}
      headerExtra={
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-foreground">{partyName}</span>
          <button
            type="button"
            onClick={onBack}
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            {t("paymentChangeCustomer")}
          </button>
        </div>
      }
    />
  );
}

export function QuickRecordPaymentDialog({
  open,
  onOpenChange,
  initialParty = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open straight on this customer's payment step (e.g. "Settle" on a credit bill) instead of the search list. */
  initialParty?: PartyOption | null;
}) {
  const t = useTranslations("Customers");
  const tCommon = useTranslations("Common");
  const [parties, setParties] = useState<PartyOption[] | null>(null);
  const [pickedParty, setSelected] = useState<PartyOption | null>(null);
  const selected = pickedParty ?? initialParty;

  useEffect(() => {
    if (!open || initialParty) return;
    let cancelled = false;
    getCustomersForPayment().then((data) => {
      if (!cancelled) setParties(data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialParty]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setSelected(null);
      setParties(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {selected ? (
          <CustomerPaymentStep
            key={selected.id}
            customerId={selected.id}
            currentBalance={selected.balance}
            partyName={selected.name}
            partyPhone={selected.phone}
            onDone={() => handleOpenChange(false)}
            onBack={() => (initialParty ? handleOpenChange(false) : setSelected(null))}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("recordPaymentTitle")}</DialogTitle>
              <DialogDescription>{t("paymentSearchDescription")}</DialogDescription>
            </DialogHeader>
            <PartySearchList
              parties={parties ?? []}
              onSelect={setSelected}
              searchPlaceholder={t("paymentSearchPlaceholder")}
              noResultsText={t("paymentSearchNoResults")}
              loadingText={tCommon("loading")}
              loading={parties === null}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
