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
  | "unitLabel"
  | "barcode"
  | "reorderLevel"
  | "prescriptionRequired"
  | "openingStock"
  | "openingStockCost";

export type MedicineImportFieldSpec = {
  key: MedicineImportFieldKey;
  /** If true, a row can't be imported until this is mapped (only `name`). */
  mustMap: boolean;
  kind: "text" | "number" | "gst" | "boolean";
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
    defaultValue: "0",
  },
  {
    key: "sellingPrice",
    mustMap: false,
    kind: "number",
    // "rate"/"price" alone are ambiguous with purchase-side columns (pur_rate, cost) —
    // excludeKeywords stops those from matching even via substring-contains.
    aliases: ["mrp", "selling price", "sale price", "sales rate", "retail price", "rate", "price"],
    excludeKeywords: ["pur", "cost", "buy"],
    defaultValue: "0",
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
    kind: "number",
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

/**
 * Greedy best-score-first assignment: score every (header, field) pair, then
 * repeatedly take the highest-scoring pair whose header and field are both
 * still free. Guarantees no header or field is claimed twice.
 */
export function autoMapColumns(headers: string[]): ColumnAutoMapping {
  const candidates: { header: string; field: MedicineImportFieldKey; score: number }[] = [];

  for (const header of headers) {
    const normalizedHeader = normalizeText(header);
    if (!normalizedHeader) continue;
    for (const field of MEDICINE_IMPORT_FIELDS) {
      const score = scoreHeaderForField(normalizedHeader, field);
      if (score >= MATCH_CONFIDENCE_THRESHOLD) {
        candidates.push({ header, field: field.key, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const mapping: ColumnAutoMapping = {};
  const usedHeaders = new Set<string>();
  const usedFields = new Set<MedicineImportFieldKey>();

  for (const candidate of candidates) {
    if (usedHeaders.has(candidate.header) || usedFields.has(candidate.field)) continue;
    mapping[candidate.field] = candidate.header;
    usedHeaders.add(candidate.header);
    usedFields.add(candidate.field);
  }

  return mapping;
}

export type FieldMapping =
  | { mode: "column"; header: string }
  | { mode: "fixed"; value: string }
  | { mode: "unmapped" };

export type MedicineFieldMappings = Partial<Record<MedicineImportFieldKey, FieldMapping>>;

function coerceCellValue(raw: unknown, kind: MedicineImportFieldSpec["kind"]): unknown {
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
    case "gst": {
      const cleaned = str.replace(/[%\s]/g, "");
      const num = Number(cleaned);
      return Number.isFinite(num) ? num : str;
    }
    case "boolean":
      return ["y", "yes", "true", "1", "required"].includes(str.toLowerCase());
    default:
      return str;
  }
}

/**
 * Applies a mapping config to one raw spreadsheet row, producing the
 * camelCase candidate object `medicineSchema` expects. Unmapped fields with a
 * `defaultValue` (schema-required fields like gstPercent/unitLabel) fall back
 * to it; unmapped optional fields are simply omitted. `packSize` isn't a
 * mapping target (pack-size nesting is catalog-description-only, out of
 * import scope) — it's always defaulted to 1, same as the DB column default.
 */
export function buildRowInput(
  rawRow: Record<string, unknown>,
  mappings: MedicineFieldMappings,
): Record<string, unknown> {
  const input: Record<string, unknown> = { packSize: 1 };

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

  return input;
}
