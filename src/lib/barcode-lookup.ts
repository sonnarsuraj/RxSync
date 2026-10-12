/**
 * Barcode Lookup Utility for RxSync
 * Supports 1D EAN-13/UPC barcodes via Open Food Facts / Open Beauty Facts API
 * and 2D GS1 DataMatrix AI parsing for pharmaceutical packages.
 *
 * Coverage caveat (verified against the live API, not assumed): Open Food Facts/
 * Open Beauty Facts are crowd-sourced, food/cosmetics-focused databases with thin,
 * inconsistent coverage of Indian pharmacy/OTC products, and an occasional wrong
 * match for a barcode that collides with an unrelated listed product. Treat a
 * "found" result as a time-saving starting point to verify, not a guaranteed-correct
 * fetch — the calling UI should keep every field editable and never treat this as
 * authoritative. See brain.md for the empirical test that found this.
 */

export interface BarcodeLookupResult {
  found: boolean;
  name?: string;
  company?: string;
  category?: string;
  gtin?: string;
  batchNo?: string;
  expiryDate?: string;
  mrp?: number;
  source?: "openfoodfacts" | "openbeautyfacts" | "gs1_datamatrix";
}

// Fixed-length GS1 Application Identifiers relevant to pharma packaging (per GS1
// General Specifications) — these need no field separator, since their length is
// always known. AI 10 (batch/lot) is variable-length and NOT listed here.
const GS1_FIXED_LENGTH_AIS: Record<string, number> = { "01": 14, "11": 6, "15": 6, "17": 6 };
// The actual GS1 field separator control character (Group Separator, ASCII 29) that
// a real scanner emits between two consecutive variable-length AI values.
const GS1_SEPARATOR = "\x1d";

function applyGS1AI(res: Partial<BarcodeLookupResult>, ai: string, value: string) {
  if (ai === "01" && /^\d{14}$/.test(value)) {
    res.gtin = value;
  } else if (ai === "10" && value) {
    res.batchNo = value.toUpperCase();
  } else if (ai === "17" && /^\d{6}$/.test(value)) {
    const year = 2000 + parseInt(value.slice(0, 2), 10);
    const month = parseInt(value.slice(2, 4), 10);
    let day = parseInt(value.slice(4, 6), 10);
    // GS1 spec: day "00" means "last day of that month" (very common on medicine packs).
    if (day === 0 && month >= 1 && month <= 12) day = new Date(year, month, 0).getDate();
    res.expiryDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
}

/** Walks a raw (non-parenthesized) GS1 element string AI-by-AI. */
function parseSequentialGS1(s: string): Partial<BarcodeLookupResult> {
  const res: Partial<BarcodeLookupResult> = {};
  let i = 0;
  while (i + 2 <= s.length) {
    if (s[i] === GS1_SEPARATOR) {
      i++;
      continue;
    }
    const ai = s.slice(i, i + 2);
    if (!/^\d{2}$/.test(ai)) break;
    i += 2;
    let value: string;
    const fixedLen = GS1_FIXED_LENGTH_AIS[ai];
    if (fixedLen) {
      value = s.slice(i, i + fixedLen);
      i += fixedLen;
    } else {
      const sepIdx = s.indexOf(GS1_SEPARATOR, i);
      value = sepIdx === -1 ? s.slice(i) : s.slice(i, sepIdx);
      i = sepIdx === -1 ? s.length : sepIdx;
    }
    applyGS1AI(res, ai, value);
  }
  return res;
}

/**
 * Parses GS1 Application Identifiers from a 2D DataMatrix barcode.
 * AI 01 = GTIN (14 digits), AI 10 = Batch/Lot Number, AI 17 = Expiry Date (YYMMDD).
 *
 * Handles two forms: the parenthesized human-readable form some 2D imagers can be
 * configured to emit (e.g. "(01)08901234567890(17)281231(10)BATCH99"), and the raw
 * element string most keyboard-wedge scanners actually emit by default (no
 * parentheses — fixed-length AIs need no separator, a variable-length one like
 * batch is closed by a GS control character or is simply the last field).
 *
 * Deliberately does NOT treat "starts with 14+ digits" as GS1 data on its own —
 * that misidentifies a plain, non-GS1 barcode as having a GTIN. Only a string
 * that actually opens with AI 01 (GTIN) is attempted.
 */
export function parseGS1DataMatrix(rawBarcode: string): Partial<BarcodeLookupResult> {
  const clean = rawBarcode.trim();

  if (/^\(\d{2,4}\)/.test(clean)) {
    const res: Partial<BarcodeLookupResult> = {};
    const re = /\((\d{2,4})\)([^(]*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(clean))) {
      applyGS1AI(res, m[1], m[2].trim());
    }
    return res;
  }

  if (/^01\d{14}/.test(clean)) {
    return parseSequentialGS1(clean);
  }

  return {};
}

export async function lookupBarcode(rawBarcode: string): Promise<BarcodeLookupResult> {
  const barcode = rawBarcode.replace(/\D/g, "");
  const parsedGS1 = parseGS1DataMatrix(rawBarcode);

  if (!barcode || barcode.length < 8) {
    if (parsedGS1.gtin || parsedGS1.batchNo) {
      return { found: true, ...parsedGS1, source: "gs1_datamatrix" };
    }
    return { found: false };
  }

  // Try Open Food Facts, then Open Beauty Facts, each with a 3-second timeout so a
  // slow/unreachable API never blocks the UI — falls through to manual entry.
  for (const [base, source] of [
    ["https://world.openfoodfacts.org", "openfoodfacts"],
    ["https://world.openbeautyfacts.org", "openbeautyfacts"],
  ] as const) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${base}/api/v2/product/${barcode}.json`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.status === 1 && data.product) {
          const p = data.product;
          const name = p.product_name || p.product_name_en || "";
          const company = p.brands || "";
          // Deliberately not mapping categories_hierarchy to `category`: Open Food/
          // Beauty Facts' consumer-goods taxonomy (snacks, hair care, ...) isn't
          // meaningful for pharmacy classification, and a live check against this
          // exact API turned up a listing tagged "incorrect product type" — a
          // crowdsourced data-quality flag, not a real category, that would have
          // been written straight into a medicine record.

          if (name) {
            return {
              found: true,
              name,
              company: company || undefined,
              gtin: parsedGS1.gtin || barcode,
              batchNo: parsedGS1.batchNo,
              expiryDate: parsedGS1.expiryDate,
              source,
            };
          }
        }
      }
    } catch (err) {
      console.warn(`${source} lookup failed or timed out:`, err);
    }
  }

  // Neither online database had it, but a genuine GS1 DataMatrix scan still gives us
  // real batch/expiry/GTIN data parsed locally — surface that rather than nothing.
  if (parsedGS1.gtin || parsedGS1.batchNo) {
    return { found: true, ...parsedGS1, source: "gs1_datamatrix" };
  }

  return { found: false };
}
