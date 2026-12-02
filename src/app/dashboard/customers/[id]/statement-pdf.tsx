"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileDown, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { WhatsAppIcon } from "@/components/support-whatsapp";
import { canShareFileNatively } from "@/lib/invoice-pdf";
import { canvasToMultiPageA4PdfBlob } from "@/lib/pdf-utils";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";

export type StatementPdfRow = { date: string; particulars: string; debit: number; credit: number; balance: number };
export type StatementPdfData = {
  storeName: string;
  customerName: string;
  customerPhone: string | null;
  customerId: number;
  /** "02 Dec 2026, 11:40 AM" (IST), formatted on the server. */
  generatedLabel: string;
  /** Oldest first, only lines that moved the balance. */
  rows: StatementPdfRow[];
  closingBalance: number;
  /** "Balance due: ₹…" / "Advance: ₹…" / "Settled" in the user's language (same as the text statement). */
  balanceText: string;
};

const LINK_TTL_SECONDS = 7 * 24 * 60 * 60;
const money = (n: number) => (n ? formatCurrency(n) : "");

/**
 * "Statement PDF": the customer's account statement as a real PDF (store owners asked for a PDF, not only the text
 * message). Rendered from a hidden A4 sheet (so ₹ and Marathi/Hindi names print correctly), uploaded to the store's
 * own folder for a 7-day link, then: on a phone the OS share sheet attaches the actual file in WhatsApp; anywhere the
 * link can go out on WhatsApp, or the file can be downloaded. Same flow as invoice sharing.
 */
export function StatementPdfButton({ data }: { data: StatementPdfData }) {
  const t = useTranslations("CustomersPlus");
  const [open, setOpen] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);
  const [phone, setPhone] = useState(data.customerPhone ?? "");
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileName = `Statement-${data.customerName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || data.customerId}.pdf`;

  async function generate() {
    setOpen(true);
    setBusy(true);
    setBlob(null);
    setLink(null);
    setRendering(true);
    try {
      // Let React mount the hidden sheet and the fonts settle before taking the picture.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await document.fonts?.ready?.catch(() => undefined);
      const sheet = sheetRef.current;
      if (!sheet) throw new Error("statement sheet not mounted");
      const { default: html2canvas } = await import("html2canvas-pro");
      // windowWidth: lay the capture out as a desktop-width window, so a 360px phone viewport can't clip the A4 sheet.
      const canvas = await html2canvas(sheet, { scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: 1024 });
      const pdf = await canvasToMultiPageA4PdfBlob(canvas);
      setBlob(pdf);
      setCanShareFile(canShareFileNatively(new File([pdf], fileName, { type: "application/pdf" })));

      // The customer link is best effort: without it the file can still be shared or downloaded.
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        const { data: auth } = await supabase.auth.getUser();
        const { data: profile } = auth.user
          ? await supabase.from("profiles").select("store_id").eq("id", auth.user.id).single()
          : { data: null };
        if (profile?.store_id) {
          const path = `${profile.store_id}/statement-${data.customerId}-${Date.now()}.pdf`;
          const up = await supabase.storage.from("invoice-pdfs").upload(path, pdf, { contentType: "application/pdf", upsert: false });
          if (!up.error) {
            const signed = await supabase.storage.from("invoice-pdfs").createSignedUrl(path, LINK_TTL_SECONDS);
            if (signed.data?.signedUrl) setLink(signed.data.signedUrl);
          }
        }
      } catch (e) {
        console.error("Statement PDF link failed:", e);
      }
    } catch (e) {
      console.error("Statement PDF failed:", e);
      toast.error(t("statementPdfFailed"));
      setOpen(false);
    } finally {
      setRendering(false);
      setBusy(false);
    }
  }

  // A fresh tap = fresh user activation, so the share sheet opens (generating took too long to share from there).
  async function shareFile() {
    if (!blob) return;
    try {
      await navigator.share({ files: [new File([blob], fileName, { type: "application/pdf" })], title: fileName });
      setOpen(false);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      toast.error(t("statementPdfShareFailed"));
    }
  }

  function download() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function sendLink() {
    if (!link || !isPlausiblePhone(phone)) return;
    const message = t("statementPdfMessage", { name: data.customerName, store: data.storeName, balance: data.balanceText, url: link });
    window.open(buildWhatsAppShareUrl(phone, message), "_blank", "noopener,noreferrer");
    setOpen(false);
  }

  const totals = data.rows.reduce((s, r) => ({ debit: s.debit + r.debit, credit: s.credit + r.credit }), { debit: 0, credit: 0 });

  return (
    <>
      <Button type="button" variant="outline" className="flex-1 gap-1.5 whitespace-nowrap sm:flex-none" onClick={generate} disabled={busy} loading={busy}>
        <FileDown className="h-4 w-4" />
        {t("statementPdf")}
      </Button>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("statementPdfTitle")}</DialogTitle>
            <DialogDescription>{busy ? t("statementPdfGenerating") : t("statementPdfHint")}</DialogDescription>
          </DialogHeader>
          {busy ? (
            <div className="flex items-center justify-center py-8" aria-live="polite">
              <span className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden />
            </div>
          ) : blob ? (
            <div className="flex flex-col gap-3">
              {canShareFile ? (
                <Button type="button" className="w-full gap-2" onClick={shareFile}>
                  <Share2 className="size-4" /> {t("statementPdfShare")}
                </Button>
              ) : null}
              {link ? (
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <Input
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t("statementPdfPhone")}
                    aria-label={t("statementPdfPhone")}
                  />
                  <Button
                    type="button"
                    variant={canShareFile ? "outline" : "default"}
                    className="w-full gap-2"
                    disabled={!isPlausiblePhone(phone)}
                    onClick={sendLink}
                  >
                    <WhatsAppIcon className="size-4" /> {t("statementPdfSendLink")}
                  </Button>
                </div>
              ) : null}
              <Button type="button" variant="outline" className="w-full gap-2" onClick={download}>
                <Download className="size-4" /> {t("statementPdfDownload")}
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* The A4 sheet the PDF is drawn from: mounted only while generating, at the viewport origin BEHIND the page
          (z-index -1). Not off screen: html2canvas crops by the element's page position, and a far negative left gave a
          blank capture; nor display:none, which has no layout. It draws only this subtree, so what's in front doesn't
          matter. Fixed light colours so it prints the same in dark mode. */}
      {rendering && typeof document !== "undefined"
        ? createPortal(
            <div aria-hidden style={{ position: "fixed", left: 0, top: 0, width: 794, zIndex: -1, pointerEvents: "none" }}>
              <div ref={sheetRef} style={{ width: 794, padding: 40, background: "#ffffff", color: "#0f172a", fontSize: 12, lineHeight: 1.45 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid #059669", paddingBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 700 }}>{data.storeName}</div>
                    <div style={{ fontSize: 13, color: "#475569", marginTop: 2 }}>Account Statement</div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: 11, color: "#475569" }}>
                    <div>Generated {data.generatedLabel}</div>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, marginBottom: 14 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>Customer</div>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>{data.customerName}</div>
                    {data.customerPhone ? <div style={{ color: "#475569" }}>{data.customerPhone}</div> : null}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 11, color: "#64748b" }}>{data.closingBalance < 0 ? "Advance held" : "Balance due"}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: data.closingBalance > 0 ? "#b45309" : "#047857" }}>
                      {formatCurrency(Math.abs(data.closingBalance))}
                    </div>
                  </div>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#f1f5f9", textAlign: "left" }}>
                      <th style={{ padding: "6px 8px", width: 88 }}>Date</th>
                      <th style={{ padding: "6px 8px" }}>Particulars</th>
                      <th style={{ padding: "6px 8px", textAlign: "right", width: 100 }}>Debit</th>
                      <th style={{ padding: "6px 8px", textAlign: "right", width: 100 }}>Credit</th>
                      <th style={{ padding: "6px 8px", textAlign: "right", width: 110 }}>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "5px 8px", whiteSpace: "nowrap" }}>{r.date}</td>
                        <td style={{ padding: "5px 8px" }}>{r.particulars}</td>
                        <td style={{ padding: "5px 8px", textAlign: "right" }}>{money(r.debit)}</td>
                        <td style={{ padding: "5px 8px", textAlign: "right", color: "#047857" }}>{money(r.credit)}</td>
                        <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>{formatCurrency(r.balance)}</td>
                      </tr>
                    ))}
                    {data.rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 16, textAlign: "center", color: "#64748b" }}>
                          No udhaar entries
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#f8fafc", fontWeight: 700, borderTop: "2px solid #cbd5e1" }}>
                      <td style={{ padding: "6px 8px" }} colSpan={2}>
                        Total
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "right" }}>{formatCurrency(totals.debit)}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right" }}>{formatCurrency(totals.credit)}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right" }}>{formatCurrency(data.closingBalance)}</td>
                    </tr>
                  </tfoot>
                </table>
                <div style={{ marginTop: 18, fontSize: 10, color: "#94a3b8" }}>
                  Debit = udhaar added · Credit = payment received or adjusted. Generated with RxSync.
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
