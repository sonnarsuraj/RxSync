// Invoice paper sizes, shared by the server page (reads the cookie / ?paper=) and the client toggle. Plain module on
// purpose: values exported from a "use client" file are client references on the server, not callable there.

/** Remembers the chosen paper size for this browser, so the next invoice opens the same way. */
export const PAPER_COOKIE = "rx_invoice_paper";

/** a4 = A4 portrait · a5 = A5 landscape (half sheet lying sideways) · a5p = A5 portrait (half sheet standing up). */
export type Paper = "a4" | "a5" | "a5p";

/** Any stored / URL value -> a known paper size (unknown -> A4). */
export function parsePaper(value: string | undefined | null): Paper {
  return value === "a5" || value === "a5p" ? value : "a4";
}

/**
 * Will this bill fit on ONE printed page? A one-page bill is stretched to fill the sheet (column lines down to the
 * totals); a longer bill must print as a plain page-by-page flow instead, because the stretched (flex) layout
 * breaks across pages in Chrome: the totals box overlapped the last rows on page 2 (tested 2026-12-08).
 * Estimate in "lines": a product name wraps every `perLine` characters; the GST summary grows one line per extra
 * rate; edit history printed on the bill costs its lines. Caps are on the safe side: a bill that would just fit
 * goes to flow mode (still correct, only not stretched), never the other way round.
 */
export function fitsOnePage(paper: Paper, productNames: string[], extraLines = 0, gstRates = 1): boolean {
  const landscape = paper === "a5";
  const perLine = landscape ? 48 : 20;
  const cap = landscape ? 9 : 17;
  const itemLines = productNames.reduce((sum, name) => sum + Math.max(1, Math.ceil((name ?? "").trim().length / perLine)), 0);
  return itemLines + extraLines + Math.max(0, gstRates - 1) <= cap;
}
