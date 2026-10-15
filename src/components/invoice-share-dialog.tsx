"use client";

import { useEffect, useState } from "react";
import { Printer, MessageCircle, Loader2, MoreVertical, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { canShareFileNatively, createInvoiceShareLink } from "@/lib/invoice-pdf";
import { cn } from "@/lib/utils";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";

type Step = "choice" | "generating" | "share";

export function InvoiceShareDialog({
  saleId,
  billNo,
  customerName,
  customerPhone,
  total,
  saleDateLabel,
  label,
  size = "default",
  className,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  saleId: number;
  billNo: string;
  customerName: string;
  customerPhone: string | null;
  total: number;
  saleDateLabel: string;
  /**
   * Labelled WhatsApp button for a toolbar that already has its own Print
   * button: it skips the Print / WhatsApp choice and goes straight to the PDF.
   * Without it, a compact ⋮ icon that offers both (bill lists).
   */
  label?: string;
  size?: "default" | "sm";
  className?: string;
  /** Pass both to open it from outside (no trigger button), e.g. from a toast. A phone needs the share steps here
   * (fresh taps), which a blank tab opened ahead of the PDF cannot give. Use together with `label`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (value: boolean) => {
    if (isControlled) controlledOnOpenChange?.(value);
    else setInternalOpen(value);
  };
  const [step, setStep] = useState<Step>("choice");
  const [phone, setPhone] = useState(customerPhone ?? "");
  const [message, setMessage] = useState("");
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);

  const invoiceUrl = `/dashboard/sales/${saleId}/invoice`;

  const handlePrint = () => {
    window.open(invoiceUrl, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const handleGeneratePdf = async () => {
    setStep("generating");
    try {
      // Always make the PDF and its customer link. On a phone the OS share
      // sheet (which attaches the real file in WhatsApp) is offered as a
      // separate button on the next step: navigator.share only works within a
      // few seconds of a tap, and generating the PDF takes longer than that,
      // so calling it here silently failed on real phones.
      const { blob, url } = await createInvoiceShareLink(saleId);
      setPdfBlob(blob);
      setCanShareFile(canShareFileNatively(new File([blob], `Invoice-${billNo}.pdf`, { type: "application/pdf" })));
      setMessage(
        `Hello ${customerName},
Here is your invoice #${billNo} dated ${saleDateLabel}.
Total: ₹${total.toFixed(2)}

View / download PDF: ${url}

Thank you for shopping with us!`,
      );
      setStep("share");
    } catch (e) {
      // Raw errors here (a tainted-canvas SecurityError, a Postgres/Storage
      // message) are meaningless to a store owner — log for debugging, show
      // one plain-language message with a working fallback instead.
      console.error("Invoice PDF share failed:", e);
      toast.error("Couldn't generate the invoice PDF. Try Print instead.");
      if (label) setOpen(false);
      else setStep("choice");
    }
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setStep("choice");
      setPhone(customerPhone ?? "");
      setPdfBlob(null);
      if (label) void handleGeneratePdf();
    }
  };

  // Opened from outside: run the same start-up the trigger button does.
  useEffect(() => {
    if (!isControlled || !controlledOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep("choice");
    setPhone(customerPhone ?? "");
    setPdfBlob(null);
    if (label) void handleGeneratePdf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledOpen]);

  // Fresh tap = fresh user activation, so the OS share sheet opens and
  // WhatsApp attaches the actual PDF file.
  const handleShareFile = async () => {
    if (!pdfBlob) return;
    const file = new File([pdfBlob], `Invoice-${billNo}.pdf`, { type: "application/pdf" });
    try {
      await navigator.share({ files: [file], title: `Invoice #${billNo}`, text: `Invoice #${billNo} — ₹${total.toFixed(2)}` });
      setOpen(false);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      toast.error("Couldn't open the share menu. Use Send via WhatsApp below.");
    }
  };

  const handleSend = () => {
    if (!isPlausiblePhone(phone)) return;
    window.open(buildWhatsAppShareUrl(phone, message), "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const handleDownloadPdf = () => {
    if (!pdfBlob) return;
    const url = URL.createObjectURL(pdfBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Invoice-${billNo}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {isControlled ? null : (
      <DialogTrigger
        render={
          label ? (
            <Button
              type="button"
              variant="outline"
              size={size}
              className={cn("gap-2 shadow-xs text-[#128C7E] border-[#25D366]/40 hover:bg-[#25D366]/10 hover:text-[#128C7E]", className)}
              title="Share the invoice PDF on WhatsApp"
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-primary"
              title="Invoice options"
            />
          )
        }
      >
        {label ? (
          <>
            <MessageCircle className="h-4 w-4" /> {label}
          </>
        ) : (
          <MoreVertical className="h-4 w-4" />
        )}
      </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-lg">
        {step === "choice" && (
          <>
            <DialogHeader>
              <DialogTitle>Invoice #{billNo}</DialogTitle>
              <DialogDescription>What would you like to do with this invoice?</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Button type="button" variant="outline" className="justify-start gap-2 h-auto py-3 whitespace-normal" onClick={handlePrint}>
                <Printer className="h-4 w-4 shrink-0" />
                <div className="min-w-0 text-left">
                  <div className="font-medium">Open &amp; Print Invoice</div>
                  <div className="text-xs text-muted-foreground font-normal">Opens the printable invoice in a new tab</div>
                </div>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="justify-start gap-2 h-auto py-3 whitespace-normal text-[#25D366] hover:text-[#128C7E] hover:bg-[#25D366]/10 border-[#25D366]/30"
                onClick={handleGeneratePdf}
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <div className="min-w-0 text-left">
                  <div className="font-medium">Share as PDF on WhatsApp</div>
                  <div className="text-xs opacity-80 font-normal">Generates the invoice as a PDF and shares it via WhatsApp</div>
                </div>
              </Button>
            </div>
          </>
        )}

        {step === "generating" && (
          <>
            <DialogHeader>
              <DialogTitle>Preparing PDF…</DialogTitle>
              <DialogDescription>Generating and uploading the invoice, this only takes a moment.</DialogDescription>
            </DialogHeader>
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          </>
        )}

        {step === "share" && (
          <>
            <DialogHeader>
              <DialogTitle>Share via WhatsApp</DialogTitle>
              <DialogDescription>
                Check the number and message, then send. WhatsApp opens with this text and the PDF
                link ready; to send the PDF file itself, download it and attach it in the chat.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              {canShareFile ? (
                <Button type="button" onClick={handleShareFile} className="h-12 bg-[#25D366] text-base text-white hover:bg-[#128C7E]">
                  <MessageCircle className="mr-1.5 h-5 w-5" /> Send PDF file (WhatsApp)
                </Button>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="invoice-share-phone">Phone number</Label>
                <Input
                  id="invoice-share-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="invoice-share-message">Message</Label>
                <Textarea
                  id="invoice-share-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={7}
                  className="text-xs"
                />
              </div>
              {pdfBlob && (
                <Button type="button" variant="outline" size="sm" className="self-start gap-1.5" onClick={handleDownloadPdf}>
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </Button>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => (label ? setOpen(false) : setStep("choice"))}>
                {label ? "Cancel" : "Back"}
              </Button>
              <Button
                type="button"
                onClick={handleSend}
                disabled={!isPlausiblePhone(phone)}
                className="bg-[#25D366] text-white hover:bg-[#128C7E]"
              >
                <MessageCircle className="mr-1.5 h-4 w-4" /> Send via WhatsApp
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
