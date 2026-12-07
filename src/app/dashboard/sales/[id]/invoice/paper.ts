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
