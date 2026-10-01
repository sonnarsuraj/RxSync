// Client-side PDF generation for a single company's Stock Statement
// (Reports → Company Wise → pick one company → Download PDF). Unlike
// invoice-pdf.ts, no iframe/separate-page load is needed here — the table
// is already rendered on screen (the user is looking at exactly the company
// they picked), so this just snapshots that DOM node directly and hands the
// result to the shared pdf-utils pagination helper.
"use client";

import { canvasToMultiPageA4PdfBlob } from "@/lib/pdf-utils";

export async function generateElementPdfBlob(element: HTMLElement): Promise<Blob> {
  const { default: html2canvas } = await import("html2canvas-pro");

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
  });

  return canvasToMultiPageA4PdfBlob(canvas);
}
