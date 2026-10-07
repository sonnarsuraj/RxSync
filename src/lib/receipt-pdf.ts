"use client";

// Client-side Receipt Voucher PDF generation.
// Loads the receipt page (/dashboard/customers/[customerId]/receipt/[txId]) into an
// off-screen iframe and snapshots the #receipt-print-sheet element.

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const CAPTURE_IFRAME_WIDTH = 900;
const TARGET_ELEMENT_ID = "receipt-print-sheet";
const POLL_INTERVAL_MS = 100;
const LOAD_TIMEOUT_MS = 20000;

function waitForReceiptElement(
  customerId: number,
  txId: number,
): Promise<{ iframe: HTMLIFrameElement; target: HTMLElement }> {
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
    iframe.src = `/dashboard/customers/${customerId}/receipt/${txId}`;

    const startedAt = Date.now();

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

      // Wait for the page's CSS to lay the sheet out: before that it has zero
      // size and the PDF comes out empty / jsPDF throws (same race fixed in
      // invoice-pdf.ts, lost about half the time on phones).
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
        reject(new Error("Timed out loading the receipt page"));
        return;
      }

      window.setTimeout(poll, POLL_INTERVAL_MS);
    };

    poll();
  });
}

async function settle(iframe: HTMLIFrameElement) {
  const doc = iframe.contentDocument;
  if (doc?.fonts?.ready) {
    await doc.fonts.ready.catch(() => undefined);
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

export async function generateReceiptPdfBlob(
  customerId: number,
  txId: number,
): Promise<Blob> {
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
    import("jspdf"),
    import("html2canvas-pro"),
  ]);
  const { iframe, target } = await waitForReceiptElement(customerId, txId);
  try {
    await settle(iframe);

    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: CAPTURE_IFRAME_WIDTH,
    });

    const imgData = canvas.toDataURL("image/jpeg", 0.95);
    const imgHeightMm = (canvas.height * A4_WIDTH_MM) / canvas.width;

    const pdf = new jsPDF("p", "mm", "a4");
    let heightLeft = imgHeightMm;
    let position = 0;
    pdf.addImage(imgData, "JPEG", 0, position, A4_WIDTH_MM, imgHeightMm);
    heightLeft -= A4_HEIGHT_MM;
    while (heightLeft > 0) {
      position = heightLeft - imgHeightMm;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, position, A4_WIDTH_MM, imgHeightMm);
      heightLeft -= A4_HEIGHT_MM;
    }

    return pdf.output("blob");
  } finally {
    iframe.remove();
  }
}
