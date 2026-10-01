// Shared multi-page A4 PDF assembly from an already-captured canvas — used
// by both invoice-pdf.ts (captures via an off-screen iframe) and
// stock-statement-pdf.ts (captures an already-rendered on-screen element
// directly). Only the capture step differs between them; this is the part
// that was identical in both and is now factored out per AGENTS.md's reuse
// rule, so a future change to the pagination/quality math only has to
// happen once.
"use client";

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

export async function canvasToMultiPageA4PdfBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");

  // JPEG, not PNG: a lossless PNG of this kind of capture (mostly flat white
  // with sharp text/rules) runs several MB for even a single page — see
  // invoice-pdf.ts's original measurement (8.4MB -> 231KB switching to
  // JPEG at this quality, no visible loss at normal zoom).
  const imgData = canvas.toDataURL("image/jpeg", 0.92);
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
}
