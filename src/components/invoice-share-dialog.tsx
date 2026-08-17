"use client";

import { useState } from "react";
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
import { createClient } from "@/lib/supabase/client";
import { generateInvoicePdfBlob } from "@/lib/invoice-pdf";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";

type Step = "choice" | "generating" | "share";

// Signed URL lifetime for a shared invoice PDF — long enough that a customer
// who doesn't open the WhatsApp message right away can still use the link,
// short enough that a stale link (invoice data is financial/PII) doesn't
// stay live indefinitely.
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7;

// Windows/macOS Chromium browsers report navigator.canShare({files}) === true
// too — Chrome on Windows has its own OS-level "Share" flyout (Mail, OneNote,
// Phone Link, Nearby Sharing, a WhatsApp *desktop app* tile only if that app
// is installed, etc.), which is a confusing dead end for a store owner who
// just uses WhatsApp Web in the browser and doesn't have the desktop app
// installed. The native file-share sheet is only actually a good outcome on
// phones (Android/iOS), where picking WhatsApp attaches the real file
// in-chat — so it's gated to those, and every other device (including
// Windows/Mac/ChromeOS/tablets) goes straight to the upload+signed-link
// flow below, which opens WhatsApp Web with the chat pre-filled instead.
function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaData = (navigator as { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === "boolean") return uaData.mobile;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  // iPadOS Safari reports its platform as "Macintosh" by default (Apple's
  // "Request Desktop Website" behavior since iPadOS 13, and userAgentData
  // doesn't exist in Safari at all) — the standard way to still catch a real
  // iPad is touch support on a "Mac" platform, since an actual Mac has none.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function InvoiceShareDialog({
  saleId,
  billNo,
  customerName,
  customerPhone,
  total,
  saleDateLabel,
}: {
  saleId: number;
  billNo: string;
  customerName: string;
  customerPhone: string | null;
  total: number;
  saleDateLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("choice");
  const [phone, setPhone] = useState(customerPhone ?? "");
  const [message, setMessage] = useState("");
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);

  const invoiceUrl = `/dashboard/sales/${saleId}/invoice`;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setStep("choice");
      setPhone(customerPhone ?? "");
      setPdfBlob(null);
    }
  };

  const handlePrint = () => {
    window.open(invoiceUrl, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const handleGeneratePdf = async () => {
    setStep("generating");
    try {
      const blob = await generateInvoicePdfBlob(saleId);
      setPdfBlob(blob);

      // Prefer handing the OS the real PDF file directly on phones — the
      // native "Share to..." sheet there attaches the actual file into the
      // WhatsApp chat, not just a link. wa.me's click-to-chat link can only
      // ever pre-fill text; native file attachment otherwise needs the paid
      // WhatsApp Business Cloud API. Desktop browsers skip this entirely
      // (see isMobileDevice's comment) and fall straight through to the
      // upload+link flow below, which works with WhatsApp Web.
      const file = new File([blob], `Invoice-${billNo}.pdf`, { type: "application/pdf" });
      if (isMobileDevice() && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Invoice #${billNo}`,
            text: `Invoice #${billNo} — ₹${total.toFixed(2)}`,
          });
          setOpen(false);
          return;
        } catch (shareError) {
          if (shareError instanceof Error && shareError.name === "AbortError") {
            setStep("choice");
            return;
          }
          // Any other failure (e.g. lost user-activation window on a slow
          // device) — fall through to the link-based flow below instead of
          // dead-ending.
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

      const path = `${profile.store_id}/invoice-${saleId}-${Date.now()}.pdf`;
      const { error: uploadError } = await supabase.storage
        .from("invoice-pdfs")
        .upload(path, blob, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw uploadError;

      const { data: signed, error: signError } = await supabase.storage
        .from("invoice-pdfs")
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
      if (signError || !signed) throw signError ?? new Error("Could not create a share link");

      setMessage(
        `Hello ${customerName},\nHere is your invoice #${billNo} dated ${saleDateLabel}.\nTotal: ₹${total.toFixed(2)}\n\nView / download PDF: ${signed.signedUrl}\n\nThank you for shopping with us!`,
      );
      setStep("share");
    } catch (e) {
      // Raw errors here (a tainted-canvas SecurityError, a Postgres/Storage
      // message) are meaningless to a store owner — log for debugging, show
      // one plain-language message with a working fallback instead.
      console.error("Invoice PDF share failed:", e);
      toast.error("Couldn't generate the invoice PDF. Try Print instead.");
      setStep("choice");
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
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-primary"
            title="Invoice options"
          />
        }
      >
        <MoreVertical className="h-4 w-4" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        {step === "choice" && (
          <>
            <DialogHeader>
              <DialogTitle>Invoice #{billNo}</DialogTitle>
              <DialogDescription>What would you like to do with this invoice?</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Button type="button" variant="outline" className="justify-start gap-2 h-auto py-3" onClick={handlePrint}>
                <Printer className="h-4 w-4 shrink-0" />
                <div className="text-left">
                  <div className="font-medium">Open &amp; Print Invoice</div>
                  <div className="text-xs text-muted-foreground font-normal">Opens the printable invoice in a new tab</div>
                </div>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="justify-start gap-2 h-auto py-3 text-[#25D366] hover:text-[#128C7E] hover:bg-[#25D366]/10 border-[#25D366]/30"
                onClick={handleGeneratePdf}
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <div className="text-left">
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
                Enter the recipient&apos;s number and review the message before sending. &quot;Send via
                WhatsApp&quot; opens WhatsApp Web (if you&apos;re logged in on this browser) or the
                WhatsApp app with this chat ready — it can only pre-fill this text, not attach a
                file directly, so if you&apos;d rather send the actual PDF, download it below and
                attach it yourself in the same chat.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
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
              <Button type="button" variant="outline" onClick={() => setStep("choice")}>
                Back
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
