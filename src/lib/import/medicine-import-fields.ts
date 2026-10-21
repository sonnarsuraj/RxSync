import { suggestGstRate } from "@/lib/gst-suggest";
/**
 * Column-matching + row-shaping logic for the bulk medicine importer.
 * Plain, deterministic heuristic scoring (no AI/LLM) so mapping behavior is
 * predictable and debuggable — a wrong guess is always traceable to a specific
 * alias/score, and the manual mapping UI is the override for anything it misses.
 * Pure/sync only — safe to import from both the client dialog and the server action.
 */

export type MedicineImportFieldKey =
  | "name"
  | "company"
  | "genericName"
  | "category"
  | "hsnCode"
  | "gstPercent"
  | "sellingPrice"
  | "mrp"
  | "unitLabel"
  | "barcode"
  | "rackLocation"
  | "reorderLevel"
  | "prescriptionRequired"
  | "packSize"
  | "secondaryPackSize"
  | "secondaryUnitLabel"
  | "openingStock"
  | "openingStockCost"
  | "batchNo"
  | "expiryDate";

export type MedicineImportFieldSpec = {
  key: MedicineImportFieldKey;
  /** If true, a row can't be imported until this is mapped (only `name`). */
  mustMap: boolean;
  kind: "text" | "number" | "quantity" | "gst" | "boolean" | "date";
  /** Alias phrases to match against uploaded headers, most-preferred first. */
  aliases: string[];
  /** Headers containing any of these are never matched to this field, even on a substring hit. */
  excludeKeywords?: string[];
  /** Used when the field is left unmapped and the DB schema still requires a value. */
  defaultValue?: string;
};

export const MEDICINE_IMPORT_FIELDS: MedicineImportFieldSpec[] = [
  {
    key: "name",
    mustMap: true,
    kind: "text",
    aliases: ["name", "medicine name", "product name", "item name", "item", "particulars", "description", "drug name"],
  },
  {
    key: "company",
    mustMap: false,
    kind: "text",
    aliases: ["company", "manufacturer", "mfg", "brand", "mfr"],
  },
  {
    key: "genericName",
    mustMap: false,
    kind: "text",
    aliases: ["generic name", "generic", "salt composition", "salt", "composition"],
  },
  {
    key: "category",
    mustMap: false,
    kind: "text",
    aliases: ["category", "group", "type"],
  },
  {
    key: "hsnCode",
    mustMap: false,
    kind: "text",
    aliases: ["hsn code", "hsn"],
  },
  {
    key: "gstPercent",
    mustMap: false,
    kind: "gst",
    aliases: ["gst percent", "gst", "tax percent", "tax"],
    // No defaultValue on purpose: a silent default (it used to be 0%) saved 155+ medicines with no GST.
    // buildRowInput resolves the rate per row (file value, else 5% from a medicine HSN) and otherwise
    // leaves it unset so the dialog asks the owner.
  },
  {
    key: "sellingPrice",
    mustMap: false,
    kind: "number",
    // "rate"/"price" alone are ambiguous with purchase-side columns (pur_rate, cost) —
    // excludeKeywords stops those from matching even via substring-contains.
    aliases: ["selling price", "sale price", "sales rate", "retail price", "rate", "price"],
    excludeKeywords: ["pur", "cost", "buy", "mrp"],
    defaultValue: "0",
  },
  {
    key: "mrp",
    mustMap: false,
    kind: "number",
    // The opening-stock batch's printed maximum retail price — distinct from
    // sellingPrice (what the shop actually charges at the counter). Legacy
    // exports commonly carry both as separate columns (e.g. "M.R.P." vs "Sales
    // Price"); when unmapped, bulkImportMedicines falls back to sellingPrice so
    // single-price files still work exactly as before this field existed —
    // and buildRowInput below does the same fallback in the other direction
    // (sellingPrice from mrp) for files with only an MRP column.
    // "m.r.p" is listed alongside "mrp" because normalizeText turns punctuation
    // into spaces — "M.R.P." would otherwise normalize to "m r p" (three words)
    // and never match the single-word alias "mrp" at all.
    aliases: ["mrp", "m.r.p", "max retail price", "printed price", "list price"],
    excludeKeywords: ["pur", "cost", "buy"],
  },
  {
    key: "unitLabel",
    mustMap: false,
    kind: "text",
    aliases: ["unit", "uom", "units"],
    defaultValue: "unit",
  },
  {
    key: "barcode",
    mustMap: false,
    kind: "text",
    aliases: ["barcode", "bar code", "ean", "upc", "code"],
  },
  {
    key: "rackLocation",
    mustMap: false,
    kind: "text",
    // "location" alone is common in Marg/Busy exports; "bin" and "shelf" are the other usual names for the same thing.
    aliases: ["rack", "rack no", "rack number", "rack location", "shelf", "shelf no", "location", "bin"],
  },
  {
    key: "reorderLevel",
    mustMap: false,
    kind: "number",
    aliases: ["reorder level", "reorder point", "min stock", "minimum stock"],
    defaultValue: "0",
  },
  {
    key: "prescriptionRequired",
    mustMap: false,
    kind: "boolean",
    aliases: ["prescription required", "rx required", "schedule h", "rx"],
    defaultValue: "false",
  },
  {
    key: "openingStock",
    mustMap: false,
    kind: "quantity",
    aliases: ["stock", "quantity", "qty", "opening stock", "current stock", "closing stock"],
    excludeKeywords: ["pur", "free", "deal"],
  },
  {
    key: "openingStockCost",
    mustMap: false,
    kind: "number",
    // Unlike sellingPrice, this IS the purchase-side value on purpose — an
    // opening-stock batch's cost is what it cost to buy, not what it sells for
    // — so "pur_cost"/"purchase cost" headers are a correct match here, not excluded.
    aliases: ["cost", "purchase cost", "purchase price", "avg cost", "average cost"],
  },
  {
    key: "packSize",
    mustMap: false,
    kind: "quantity",
    // "deal" is the common distributor-export term for a sale pack breakup
    // (e.g. "10" = 10 tablets/strip) — excluded from purchase-side "pur_deal".
    // Real Packing columns also carry things like "10x10", "10*10", "450 ml",
    // "100 tab" — "quantity" kind extracts the leading number rather than
    // failing the row.
    aliases: ["pack size", "packing", "pack", "deal", "units per pack"],
    excludeKeywords: ["pur"],
    defaultValue: "1",
  },
  {
    key: "secondaryPackSize",
    mustMap: false,
    kind: "quantity",
    // The manual Add Medicine form has an "Outer pack size"/"Outer unit" pair
    // (secondary_pack_size/secondary_unit_label — e.g. "10 strips per box",
    // where packSize/unitLabel above already describes the strip itself) that
    // had no Excel-import equivalent at all — a real parity gap, not present
    // in every sheet but with no way to bring it in when it is. No
    // defaultValue: both DB columns are genuinely optional (matches the form,
    // where this pair is also optional), so an unmapped/blank cell should
    // stay omitted, not silently default to something.
    aliases: ["outer pack size", "outer pack", "secondary pack size", "carton size", "box size", "units per box", "units per carton"],
    excludeKeywords: ["pur"],
  },
  {
    key: "secondaryUnitLabel",
    mustMap: false,
    kind: "text",
    aliases: ["outer unit", "secondary unit", "outer unit label", "carton unit", "box unit"],
  },
  {
    key: "batchNo",
    mustMap: false,
    kind: "text",
    aliases: ["batch no", "batch number", "batch", "lot no", "lot number", "lot"],
  },
  {
    key: "expiryDate",
    mustMap: false,
    kind: "date",
    aliases: ["expiry date", "expiry", "exp date", "exp", "expiration date"],
  },
];

/** Lowercase, strip punctuation/underscores to spaces, collapse whitespace. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const EXACT_SCORE = 100;
const WORD_MATCH_SCORE = 70;
const SUBSTRING_SCORE = 45;
const OVERLAP_SCORE_CAP = 35;
const PRIORITY_DECAY = 0.5; // small per-alias-index penalty so the first/best alias wins ties

function scoreHeaderForField(normalizedHeader: string, field: MedicineImportFieldSpec): number {
  if (!normalizedHeader) return 0;
  if (field.excludeKeywords?.some((kw) => normalizedHeader.includes(kw))) return 0;

  const headerWords = normalizedHeader.split(" ");
  let best = 0;

  field.aliases.forEach((alias, index) => {
    const normalizedAlias = normalizeText(alias);
    if (!normalizedAlias) return;
    const decay = index * PRIORITY_DECAY;
    const aliasWords = normalizedAlias.split(" ");

    let score: number;
    if (normalizedHeader === normalizedAlias) {
      score = EXACT_SCORE - decay;
    } else if (aliasWords.length === 1 && headerWords.includes(aliasWords[0])) {
      score = WORD_MATCH_SCORE - decay;
    } else if (normalizedHeader.includes(normalizedAlias)) {
      score = SUBSTRING_SCORE - decay;
    } else {
      const shared = aliasWords.filter((w) => headerWords.includes(w)).length;
      const overlapRatio = shared / Math.max(aliasWords.length, headerWords.length);
      score = overlapRatio * OVERLAP_SCORE_CAP;
    }
    if (score > best) best = score;
  });

  return best;
}

/** Below this, a header is left unmapped rather than guessed — wrong auto-maps are worse than none. */
export const MATCH_CONFIDENCE_THRESHOLD = 40;

export type ColumnAutoMapping = Partial<Record<MedicineImportFieldKey, string>>;

/** At or above this score, an auto-match is a real match (exact or whole-word) worth
 * trusting without a second look; between this and MATCH_CONFIDENCE_THRESHOLD it's a
 * weaker guess (substring/partial overlap) worth flagging for the user to double-check —
 * every different pharmacy's spreadsheet uses different column names, so a guess that
 * cleared the bar to be shown at all can still easily be the wrong field. */
export const MATCH_HIGH_CONFIDENCE_THRESHOLD = 70;

export type ColumnAutoMappingResult = {
  mapping: ColumnAutoMapping;
  /** Match score per mapped field — feeds the "best guess, please check" badge. */
  scores: Partial<Record<MedicineImportFieldKey, number>>;
  /** Uploaded headers that scored below MATCH_CONFIDENCE_THRESHOLD for every field —
   * surfaced so the user knows a column in their file was silently ignored rather than
   * discovering it later when data they expected just isn't there. */
  unmatchedHeaders: string[];
};

/**
 * Greedy best-score-first assignment: score every (header, field) pair, then
 * repeatedly take the highest-scoring pair whose header and field are both
 * still free. Guarantees no header or field is claimed twice.
 */
export function autoMapColumns(headers: string[]): ColumnAutoMappingResult {
  const candidates: { header: string; field: MedicineImportFieldKey; score: number }[] = [];
  const anyMatchForHeader = new Set<string>();

  for (const header of headers) {
    const normalizedHeader = normalizeText(header);
    if (!normalizedHeader) continue;
    for (const field of MEDICINE_IMPORT_FIELDS) {
      const score = scoreHeaderForField(normalizedHeader, field);
      if (score >= MATCH_CONFIDENCE_THRESHOLD) {
        candidates.push({ header, field: field.key, score });
        anyMatchForHeader.add(header);
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const mapping: ColumnAutoMapping = {};
  const scores: Partial<Record<MedicineImportFieldKey, number>> = {};
  const usedHeaders = new Set<string>();
  const usedFields = new Set<MedicineImportFieldKey>();

  for (const candidate of candidates) {
    if (usedHeaders.has(candidate.header) || usedFields.has(candidate.field)) continue;
    mapping[candidate.field] = candidate.header;
    scores[candidate.field] = candidate.score;
    usedHeaders.add(candidate.header);
    usedFields.add(candidate.field);
  }

  const unmatchedHeaders = headers.filter(
    (h) => normalizeText(h) && !anyMatchForHeader.has(h),
  );

  return { mapping, scores, unmatchedHeaders };
}

export type FieldMapping =
  | { mode: "column"; header: string }
  | { mode: "fixed"; value: string }
  | { mode: "unmapped" };

export type MedicineFieldMappings = Partial<Record<MedicineImportFieldKey, FieldMapping>>;

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function getLastDayOfMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isValidDateParts(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Normalizes a per-row expiry-date cell to ISO `YYYY-MM-DD`, or `null` if it
 * can't be confidently parsed — callers should fall back to the shared import
 * expiry date rather than guess.
 *
 * Supports free-text entries common in pharmaceutical inventory sheets:
 * - ISO: "2027-12-31", "2027/12/31"
 * - Indian/Day-first 3-part: "31/12/2027", "31-12-2027", "31.12.2027", "31/12/27"
 * - Month/Year 2-part (common in pharma stock lists): "12/27", "01/28", "06/29", "12/2027", "12-27"
 * - Text months: "Dec 2027", "Dec-27", "31 Dec 2027", "31-Dec-27"
 * - Native Excel date serial numbers: 46751 -> "2027-12-30"
 */
export function normalizeDateValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;

  // 1. Excel serial number check (numeric string or number e.g. 46751)
  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (Number.isFinite(num) && num >= 30000 && num <= 75000) {
      const jsDate = new Date(Math.round((num - 25569) * 86400 * 1000));
      const y = jsDate.getUTCFullYear();
      const m = jsDate.getUTCMonth() + 1;
      const d = jsDate.getUTCDate();
      if (isValidDateParts(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }

  // 2. Full ISO YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = str.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (isoMatch) {
    const [, yStr, mStr, dStr] = isoMatch;
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    return isValidDateParts(y, m, d) ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  }

  // 3. 3-part numeric date with 4-digit year: DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  const dmy4Match = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmy4Match) {
    const [, p1Str, p2Str, yStr] = dmy4Match;
    const p1 = Number(p1Str);
    const p2 = Number(p2Str);
    const y = Number(yStr);
    let d: number | undefined;
    let m: number | undefined;
    if (p1 > 12 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
      d = p1; m = p2;
    } else if (p2 > 12 && p2 <= 31 && p1 >= 1 && p1 <= 12) {
      m = p1; d = p2;
    } else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
      // Day-first default (Indian market)
      d = p1; m = p2;
    }
    if (d && m && isValidDateParts(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // 4. 3-part numeric date with 2-digit year: DD/MM/YY or MM/DD/YY
  const dmy2Match = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2})$/);
  if (dmy2Match) {
    const [, p1Str, p2Str, yyStr] = dmy2Match;
    const p1 = Number(p1Str);
    const p2 = Number(p2Str);
    const y = 2000 + Number(yyStr);
    let d: number | undefined;
    let m: number | undefined;
    if (p1 > 12 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
      d = p1; m = p2;
    } else if (p2 > 12 && p2 <= 31 && p1 >= 1 && p1 <= 12) {
      m = p1; d = p2;
    } else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
      d = p1; m = p2;
    }
    if (d && m && isValidDateParts(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // 5. 2-part numeric date with 4-digit year: MM/YYYY or YYYY/MM
  const my4Match = str.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
  if (my4Match) {
    const [, p1Str, p2Str] = my4Match;
    const p1 = Number(p1Str);
    const p2 = Number(p2Str);
    let m: number | undefined;
    let y: number | undefined;
    if (p1 >= 1 && p1 <= 12) { m = p1; y = p2; }
    else if (p2 >= 1 && p2 <= 12) { m = p2; y = p1; }
    if (m && y) {
      const d = getLastDayOfMonth(y, m);
      if (isValidDateParts(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }

  const y1m4Match = str.match(/^(\d{4})[\/\-\.](\d{1,2})$/);
  if (y1m4Match) {
    const [, yStr, mStr] = y1m4Match;
    const y = Number(yStr);
    const m = Number(mStr);
    if (m >= 1 && m <= 12) {
      const d = getLastDayOfMonth(y, m);
      if (isValidDateParts(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }

  // 6. 2-part numeric date with 2-digit year: MM/YY or MM-YY or M/YY (e.g. 12/27, 01/28, 6/29)
  const my2Match = str.match(/^(\d{1,2})[\/\-\.](\d{2})$/);
  if (my2Match) {
    const [, p1Str, p2Str] = my2Match;
    const p1 = Number(p1Str);
    const p2 = Number(p2Str);
    let m: number | undefined;
    let y: number | undefined;
    if (p1 >= 1 && p1 <= 12) {
      m = p1;
      y = 2000 + p2;
    } else if (p2 >= 1 && p2 <= 12) {
      m = p2;
      y = 2000 + p1;
    }
    if (m && y) {
      const d = getLastDayOfMonth(y, m);
      if (isValidDateParts(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }

  // 7. Text month dates (e.g. "Dec 2027", "Dec-27", "31 Dec 2027", "31-Dec-27", "Dec 31, 2027")
  const parts = str.split(/[\s/,\-\.]+/).filter(Boolean);
  let textMonth: number | null = null;
  const numbers: number[] = [];

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (MONTH_NAMES[lower]) {
      textMonth = MONTH_NAMES[lower];
    } else if (/^\d+$/.test(part)) {
      numbers.push(Number(part));
    }
  }

  if (textMonth && numbers.length > 0) {
    let y: number | null = null;
    let d: number | null = null;
    if (numbers.length === 1) {
      const num = numbers[0];
      if (num >= 1000) y = num;
      else if (num <= 99) y = 2000 + num;
    } else if (numbers.length >= 2) {
      const [n1, n2] = numbers;
      if (n1 >= 1000) { y = n1; d = n2; }
      else if (n2 >= 1000) { y = n2; d = n1; }
      else {
        if (n1 > 12) { d = n1; y = 2000 + n2; }
        else if (n2 > 12) { d = n2; y = 2000 + n1; }
        else { d = n1; y = 2000 + n2; }
      }
    }

    if (textMonth && y) {
      const finalDay = d && d <= 31 ? d : getLastDayOfMonth(y, textMonth);
      if (isValidDateParts(y, textMonth, finalDay)) {
        return `${y}-${String(textMonth).padStart(2, "0")}-${String(finalDay).padStart(2, "0")}`;
      }
    }
  }

  return null;
}

export function coerceCellValue(raw: unknown, kind: MedicineImportFieldSpec["kind"]): unknown {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim();
  if (str === "") return undefined;

  switch (kind) {
    case "number": {
      // Real spreadsheets carry "1,234.50" / "₹99" — strip rather than fail the row over it.
      const cleaned = str.replace(/[,₹\s]/g, "");
      const num = Number(cleaned);
      return Number.isFinite(num) ? num : str; // let zod reject non-numeric junk with a clear reason
    }
    case "quantity": {
      // Same numeric cleanup as "number", plus two patterns real Indian pharma
      // stock/packing sheets commonly use instead of a plain integer:
      const cleaned = str.replace(/[,₹\s]/g, "");
      const num = Number(cleaned);
      if (Number.isFinite(num)) return num;
      // "10x10" / "10*10" / "10×10" multi-level pack notation (e.g. 10 strips
      // of 10 tablets — "*" and the Unicode "×" are separators different
      // manufacturer/distributor exports use instead of "x", e.g. Himalaya's
      // own price-list format uses "*"; sheets copy-pasted from a printed
      // price list often carry the real multiplication glyph "×") — take the
      // first number as the sellable pack multiplier. Not anchored at the
      // end, so a 3-level notation ("1*10*10") still resolves to its first
      // number without extra cases.
      // Matched against `str`, not `cleaned` — deliberately, so a multi-word
      // trailing value ("10 in stock") still correctly fails to match instead
      // of silently resolving to 10 (`cleaned` strips ALL whitespace, which
      // would collapse "fl oz"/"in stock" into one fake "unit word"). The
      // number group itself allows an internal thousands-comma
      // (`\d[\d,]*`) so "1,000'S" still matches; the comma is stripped from
      // the captured group before parsing.
      const packMatch = str.match(/^(\d[\d,]*(?:\.\d+)?)\s*[xX*×]\s*\d[\d,]*(?:\.\d+)?/);
      if (packMatch) {
        const n = Number(packMatch[1].replace(/,/g, ""));
        if (Number.isFinite(n)) return n;
      }
      // A number with a trailing unit word: "3 Box", "25 bottle", "1 Jar",
      // "100 tab", "450 ml" — the unit itself isn't captured here (this field
      // is a plain count/multiplier), just the leading quantity. An optional
      // apostrophe right after the digits also matches "10'S"/"100'S" (curly
      // or straight quote) — the standard Indian pharma "strip of N" count
      // suffix, e.g. "10'S" on a strip means 10 tablets. Previously any of
      // these became a non-numeric string, which downstream code treats
      // identically to "not provided" — silently importing with zero stock,
      // or (for pack size specifically) failing the entire row. `[a-zA-Z]+`
      // requires one contiguous run, so a genuinely non-numeric multi-word
      // cell still falls through to the `return str` below instead of being
      // misread as a quantity.
      const unitMatch = str.match(/^(\d[\d,]*(?:\.\d+)?)\s*['’]?\s*[a-zA-Z]+\.?$/);
      if (unitMatch) {
        const n = Number(unitMatch[1].replace(/,/g, ""));
        if (Number.isFinite(n)) return n;
      }
      return str;
    }
    case "gst": {
      const cleaned = str.replace(/[%\s]/g, "");
      const num = Number(cleaned);
      return Number.isFinite(num) ? num : str;
    }
    case "boolean":
      return ["y", "yes", "true", "1", "required"].includes(str.toLowerCase());
    case "date":
      // Unparseable text becomes "no value" (undefined), not a passed-through
      // bad string — the caller falls back to the shared expiry date instead
      // of sending garbage to a date column and losing the whole row's stock.
      return normalizeDateValue(raw) ?? undefined;
    default:
      return str;
  }
}

/**
 * Applies a mapping config to one raw spreadsheet row, producing the
 * camelCase candidate object `medicineSchema` expects. Unmapped fields with a
 * `defaultValue` (schema-required fields like gstPercent/unitLabel/packSize)
 * fall back to it; unmapped optional fields are simply omitted. `batchNo`/
 * `expiryDate` are per-row overrides for the opening-stock batch created at
 * import time — no `defaultValue` here since their fallback (the shared
 * expiry date / an auto-generated batch number) is only known at import time,
 * not at field-definition time — resolved in `bulkImportMedicines`.
 */
export function buildRowInput(
  rawRow: Record<string, unknown>,
  mappings: MedicineFieldMappings,
): Record<string, unknown> {
  const input: Record<string, unknown> = {};

  for (const field of MEDICINE_IMPORT_FIELDS) {
    const mapping = mappings[field.key];
    let raw: unknown;
    if (mapping?.mode === "column") raw = rawRow[mapping.header];
    else if (mapping?.mode === "fixed") raw = mapping.value;
    else raw = field.defaultValue;

    let value = coerceCellValue(raw, field.kind);
    // A mapped column can still be blank on any given row (common in real
    // exports) — fall back to the same schema-required default an unmapped
    // field would use, rather than omitting the key and failing validation.
    if (value === undefined && field.defaultValue !== undefined) {
      value = coerceCellValue(field.defaultValue, field.kind);
    }
    if (value !== undefined) input[field.key] = value;
  }

  // GST per row, never a blind default: the file's value wins; otherwise a medicine HSN (3003/3004) is 5%
  // by law; otherwise leave it unset so the owner is asked (see needsGstChoice).
  if (input.gstPercent === undefined) {
    const suggestion = suggestGstRate(typeof input.hsnCode === "string" ? input.hsnCode : null);
    if (suggestion) input.gstPercent = suggestion.rate;
  }

  // A file with only an MRP column and no separate selling-price column is the
  // common case (most pharmacies sell at MRP) — without this, sellingPrice
  // would fall back to its 0 default and the medicine's catalog price would be
  // silently zeroed out just because the file only labeled the number "MRP".
  if (input.sellingPrice === 0 && typeof input.mrp === "number" && input.mrp > 0) {
    input.sellingPrice = input.mrp;
  }

  return input;
}

/** True when no GST rate could be determined for this row (no value in the file, no medicine HSN). */
export function needsGstChoice(input: Record<string, unknown>): boolean {
  return input.gstPercent === undefined || input.gstPercent === null;
}
