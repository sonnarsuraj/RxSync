// Client-side invoice PDF generation for the "Share as PDF on WhatsApp" flow.
// No server-side PDF renderer exists in this project (Vercel free tier makes
// a headless-Chromium server function impractical), so instead this loads the
// real invoice page (/dashboard/sales/[id]/invoice) into an off-screen
// iframe — reusing its already-correct A4 layout with zero duplication — and
// snapshots just the #invoice-print-sheet element (see that page's desktop
// A4 container) into a multi-page A4 PDF.
//
// Requires the invoice route's next.config.ts header override
// (frame-ancestors 'self' / X-Frame-Options: SAMEORIGIN) — the app's default
// headers are frame-ancestors 'none' / DENY (clickjacking protection), which
// silently blocks ANY iframe load of the page, including this same-origin
// one: the iframe just sits on about:blank forever with no error. That was
// the real cause of a live "Invoice content did not render" bug.
"use client";

import { canvasToMultiPageA4PdfBlob } from "@/lib/pdf-utils";

// jspdf/html2canvas-pro are dynamically imported inside generateInvoicePdfBlob
// below, not statically here — this module is pulled in by
// invoice-share-dialog.tsx, which is rendered unconditionally on the
// customer detail page (one button per bill), so a static import here would
// ship both libraries in that page's JS on every visit even though "Share as
// PDF" is a rare action. Same lazy-load convention already used for
// xlsx/papaparse in lib/import/.

// >= the "sm" (640px) Tailwind breakpoint so the invoice page renders its
// desktop/print A4 layout instead of the mobile card view.
const CAPTURE_IFRAME_WIDTH = 900;
const TARGET_ELEMENT_ID = "invoice-print-sheet";
const POLL_INTERVAL_MS = 100;
const LOAD_TIMEOUT_MS = 20000;

function waitForInvoiceElement(saleId: number): Promise<{ iframe: HTMLIFrameElement; target: HTMLElement }> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.top = "0";
    iframe.style.left = "-10000px";
    iframe.style.width = `${CAPTURE_IFRAME_WIDTH}px`;
    iframe.style.height = "3000px";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");

    document.body.appendChild(iframe);
    // Always the A4 layout: the page otherwise follows the paper size this browser last chose for
    // printing (A5 drops the sheet's minimum height), and the shared PDF must not depend on that.
    iframe.src = `/dashboard/sales/${saleId}/invoice?paper=a4&edits=clean&capture=1`;

    const startedAt = Date.now();

    // Deliberately NOT `iframe.onload`-based. An iframe fires its own `load`
    // event for the transient `about:blank` document created the instant
    // it's inserted into the DOM — BEFORE the real navigation even starts —
    // so a single onload handler can resolve against an empty page (this
    // was live-verified: two separate `load` events fire, the first for
    // about:blank). The transition into the real document can also briefly
    // throw a cross-origin SecurityError on `contentWindow`/`contentDocument`
    // access mid-navigation. Polling for the actual target element sidesteps
    // both — it just keeps trying through the blank phase and any transient
    // read error, and only resolves once the real page has genuinely
    // rendered the element.
    const poll = () => {
      let doc: Document | null = null;
      let href: string | null = null;
      try {
        doc = iframe.contentDocument;
        href = iframe.contentWindow?.location.href ?? null;
      } catch {
        doc = null;
        href = null;
      }

      if (href?.includes("/login")) {
        iframe.remove();
        reject(new Error("Not signed in"));
        return;
      }

      // The element exists in the HTML before the page's CSS has applied;
      // until then the A4 sheet (inside a `hidden sm:block` wrapper) has zero
      // size, html2canvas returns a 0x0 canvas and jsPDF throws "Invalid
      // argument passed to jsPDF.scale". On phones this race was lost about
      // half the time. Only resolve once the sheet is actually laid out.
      const target = doc?.getElementById(TARGET_ELEMENT_ID) ?? null;
      if (target && doc?.readyState === "complete") {
        const rect = target.getBoundingClientRect();
        if (rect.width > 100 && rect.height > 100) {
          resolve({ iframe, target });
          return;
        }
      }

      if (Date.now() - startedAt > LOAD_TIMEOUT_MS) {
        iframe.remove();
        reject(new Error("Timed out loading the invoice page"));
        return;
      }

      window.setTimeout(poll, POLL_INTERVAL_MS);
    };

    poll();
  });
}

// Fonts/images inside the iframe can still be settling right after the
// target element first appears — a couple of animation-frame ticks plus the
// iframe document's own fonts.ready is enough without an arbitrary sleep.
async function settle(iframe: HTMLIFrameElement) {
  const doc = iframe.contentDocument;
  if (doc?.fonts?.ready) {
    await doc.fonts.ready.catch(() => undefined);
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

export async function generateInvoicePdfBlob(saleId: number): Promise<Blob> {
  const { default: html2canvas } = await import("html2canvas-pro");
  const { iframe, target } = await waitForInvoiceElement(saleId);
  try {
    await settle(iframe);

    // JPEG, not PNG, in the shared pagination helper below: a lossless PNG
    // of this capture (scale 2, watermark + borders) ran ~8.4MB for a
    // single-item test invoice — dangerously close to the invoice-pdfs
    // bucket's 10MB upload cap (see next.config.ts's sibling migration),
    // and a real multi-line invoice would render taller and risk exceeding
    // it outright, failing the upload. JPEG at high quality is dramatically
    // smaller for this kind of content (mostly flat white with sharp black
    // text/rules) with no visible loss at normal zoom — verified live: same
    // test invoice dropped from 8.4MB to 231KB, text/numbers still fully
    // crisp on inspection.
    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: CAPTURE_IFRAME_WIDTH,
    });

    if (!canvas.width || !canvas.height) throw new Error("Invoice snapshot came out empty");
    return await canvasToMultiPageA4PdfBlob(canvas);
  } finally {
    iframe.remove();
  }
}

// Signed-link lifetime for a shared invoice PDF: long enough for a customer
// who opens WhatsApp later, short enough that financial/PII data doesn't stay
// public indefinitely.
const SHARE_LINK_TTL_SECONDS = 60 * 60 * 24 * 7;

/**
 * Generate the invoice PDF and upload it to the store's private
 * invoice-pdfs folder, returning the PDF and a 7-day signed link a customer
 * can open without logging in. Used by the invoice page's share dialog and
 * by billing's "WhatsApp Bill" right after checkout.
 */
export async function createInvoiceShareLink(saleId: number, existing?: Blob): Promise<{ blob: Blob; url: string }> {
  const blob = existing ?? (await generateInvoicePdfBlob(saleId));
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { data: profile } = await supabase.from("profiles").select("store_id").eq("id", user.id).single();
  if (!profile?.store_id) throw new Error("Store not found");

  const path = `${profile.store_id}/invoice-${saleId}-${Date.now()}.pdf`;
  const { error: uploadError } = await supabase.storage.from("invoice-pdfs").upload(path, blob, { contentType: "application/pdf", upsert: false });
  if (uploadError) throw uploadError;
  const { data: signed, error: signError } = await supabase.storage.from("invoice-pdfs").createSignedUrl(path, SHARE_LINK_TTL_SECONDS);
  if (signError || !signed) throw signError ?? new Error("Could not create a share link");
  return { blob, url: signed.signedUrl };
}

/** True on phones/tablets that can hand a real PDF file to WhatsApp via the OS share sheet. */
export function canShareFileNatively(file: File): boolean {
  if (typeof navigator === "undefined") return false;
  const uaData = (navigator as { userAgentData?: { mobile?: boolean } }).userAgentData;
  const mobile =
    uaData && typeof uaData.mobile === "boolean"
      ? uaData.mobile
      : /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return mobile && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}
