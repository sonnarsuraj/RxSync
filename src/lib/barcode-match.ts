import { parseGS1DataMatrix } from "@/lib/barcode-lookup";

/**
 * Turns whatever a scanner delivered (plain EAN/UPC, or a GS1 DataMatrix element
 * string) into the things the app actually needs: the exact values a medicine's
 * stored `barcode` could be, one canonical value to store, and — for GS1 packs —
 * the batch/expiry printed on that exact pack.
 */
export type ScanInfo = {
  raw: string;
  /** Every stored-barcode value that should count as this scan (zero-padding variants + raw). */
  candidates: string[];
  /** The single value to save when linking this scan to a medicine. */
  canonical: string;
  isGS1: boolean;
  batchNo?: string;
  /** yyyy-mm-dd */
  expiryDate?: string;
};

/**
 * EAN-8, UPC-A (12), EAN-13 and GTIN-14 are the same number family: a 12-digit UPC is
 * an EAN-13 with a leading zero, a GTIN-14 is an EAN-13 with a leading packaging
 * digit. Some stockist sheets / scanners store one form and the pack carries another,
 * so match on every zero-padded length instead of the literal string only.
 */
function numericVariants(digits: string): string[] {
  const out = new Set<string>([digits]);
  const stripped = digits.replace(/^0+/, "");
  if (stripped.length >= 6 && stripped.length <= 14) {
    for (const len of [8, 12, 13, 14]) {
      if (stripped.length <= len) out.add(stripped.padStart(len, "0"));
    }
  }
  return [...out];
}

/** Scanner output that is safe to treat as a barcode (not a medicine-name search). */
export function looksLikeBarcode(input: string): boolean {
  const s = input.trim();
  if (/^\d{8,14}$/.test(s)) return true;
  // GS1 DataMatrix must open with AI 01 + a 14-digit GTIN (parenthesized or raw).
  return /^\(01\)\d{14}/.test(s) || /^01\d{14}/.test(s);
}

export function parseScan(input: string): ScanInfo {
  const raw = input.trim();
  const gs1 = parseGS1DataMatrix(raw);

  if (gs1.gtin) {
    // GTIN-14 with a leading 0 is just the 13-digit EAN the pack's box carries.
    const canonical = gs1.gtin.startsWith("0") ? gs1.gtin.slice(1) : gs1.gtin;
    return {
      raw,
      candidates: [...new Set([...numericVariants(gs1.gtin), raw])],
      canonical,
      isGS1: true,
      batchNo: gs1.batchNo,
      expiryDate: gs1.expiryDate,
    };
  }

  if (/^\d+$/.test(raw)) {
    return { raw, candidates: numericVariants(raw), canonical: raw, isGS1: false };
  }

  return { raw, candidates: raw ? [raw] : [], canonical: raw, isGS1: false };
}

/** The value to store for a scanned/typed barcode (GTIN for GS1 packs, otherwise as-is). */
export function canonicalBarcode(input: string): string {
  return parseScan(input).canonical;
}

export function scanMatchesBarcode(info: ScanInfo, stored: string | null | undefined): boolean {
  return !!stored && info.candidates.includes(stored);
}

/** EAN-13 check digit for the first 12 digits (weights 1,3,1,3,… from the left). */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

/**
 * An in-store barcode for a medicine that has none, so a label can be printed for it. EAN-13
 * numbers starting with 2 are reserved for retailer-internal use and are never assigned to a real
 * product, so this can't collide with a manufacturer's barcode. Derived from the medicine id, so
 * it is unique within the store (the barcode column is unique per store).
 */
export function internalBarcodeFor(medicineId: number): string {
  const first12 = `20000${String(medicineId).padStart(7, "0")}`;
  return first12 + ean13CheckDigit(first12);
}
