// Client-side PDF generation for the Company-wise stock statement (Reports → Company Wise → one or more companies →
// Download PDF). Unlike invoice-pdf.ts, no iframe is needed: the statement is already rendered on screen, so this
// snapshots that DOM node and hands the result to the shared pdf-utils pagination helper.
"use client";

import { canvasToMultiPageA4PdfBlob } from "@/lib/pdf-utils";

/**
 * The statement tables are wider than a tablet screen, so on screen they sit in sideways-scrolling boxes, and
 * html2canvas photographs a box exactly as it is scrolled: the right columns were cut off, or (scrolled right) the
 * medicine names were (owner report, 2026-12-02). For the capture every scroll box inside is un-scrolled and laid out
 * at full width, on-screen-only controls ([data-pdf-hide]) are hidden, and everything is put back afterwards.
 */
export async function generateElementPdfBlob(element: HTMLElement): Promise<Blob> {
  const { default: html2canvas } = await import("html2canvas-pro");

  const restore: (() => void)[] = [];
  const setStyle = (el: HTMLElement, prop: "overflow" | "width" | "display" | "maxWidth", value: string) => {
    const before = el.style[prop];
    el.style[prop] = value;
    restore.push(() => {
      el.style[prop] = before;
    });
  };

  try {
    for (const el of Array.from(element.querySelectorAll<HTMLElement>("[data-pdf-hide]"))) setStyle(el, "display", "none");

    // Every scroll box: back to the left edge and no clipping. The widest content decides the capture width.
    let fullWidth = element.scrollWidth;
    for (const el of [element, ...Array.from(element.querySelectorAll<HTMLElement>("*"))]) {
      const overflowX = getComputedStyle(el).overflowX;
      if (overflowX === "auto" || overflowX === "scroll" || overflowX === "hidden") {
        fullWidth = Math.max(fullWidth, el.scrollWidth);
        const left = el.scrollLeft;
        el.scrollLeft = 0;
        restore.push(() => {
          el.scrollLeft = left;
        });
        setStyle(el, "overflow", "visible");
      }
    }
    setStyle(element, "width", `${fullWidth}px`);
    setStyle(element, "maxWidth", "none");
    // Let the browser lay the widened statement out before the picture is taken.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: Math.max(window.innerWidth, fullWidth + 32),
    });
    return await canvasToMultiPageA4PdfBlob(canvas);
  } finally {
    for (const undo of restore.reverse()) undo();
  }
}
