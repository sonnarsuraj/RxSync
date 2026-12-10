import { z } from "zod";
import { editDistance } from "./company-names";
import { isValidGSTIN } from "./validators";
import { decidePackLine, type PackDecision } from "./pack-text";

/**
 * Pure extraction schema, supplier/medicine matching, GST-mode detection, and row-level math validation
 * for Photo/PDF Purchase Bill OCR. Kept DB-free so `scripts/test-purchase-bill-scan.cjs` can test every
 * real-world scenario (Sadhana Agencies GST-exclusive bill, blank OTC batch/expiry, GSTIN dedup, etc.).
 */

export const extractedBillItemSchema = z.object({
  rawName: z.string().trim().min(1),
  hsnCode: z.string().trim().nullable().optional(),
  manufacturerCode: z.string().trim().nullable().optional(),
  packText: z.string().trim().nullable().optional(),
  batchNo: z.string().trim().nullable().optional(),
  /** YYYY-MM-DD (if MM/YY on bill, last day of that month) or null when blank on the paper. */
  expiryDate: z.string().trim().nullable().optional(),
  mrp: z.number().min(0).nullable().optional(),
  quantity: z.number().min(0),
  freeQuantity: z.number().min(0).default(0),
  rate: z.number().min(0),
  discountPercent: z.number().min(0).max(100).default(0),
  gstPercent: z.number().min(0).max(100).nullable().optional(),
  lineAmount: z.number().min(0).nullable().optional(),
});

export const extractedBillSchema = z.object({
  supplier: z.object({
    name: z.string().trim().nullable().optional(),
    gstin: z.string().trim().nullable().optional(),
    phone: z.string().trim().nullable().optional(),
    address: z.string().trim().nullable().optional(),
    drugLicenseNo: z.string().trim().nullable().optional(),
  }),
  billedTo: z
    .object({
      name: z.string().trim().nullable().optional(),
      gstin: z.string().trim().nullable().optional(),
    })
    .optional(),
  invoice: z.object({
    invoiceNumber: z.string().trim().nullable().optional(),
    /** YYYY-MM-DD */
    invoiceDate: z.string().trim().nullable().optional(),
    paymentMode: z.enum(["cash", "credit", "upi", "bank", "unknown"]).default("unknown"),
    /** True when printed item rates already include GST; false when GST is added below Gross. */
    isGstInclusive: z.boolean().nullable().optional(),
    grossAmount: z.number().min(0).nullable().optional(),
    taxAmount: z.number().min(0).nullable().optional(),
    netAmount: z.number().min(0).nullable().optional(),
  }),
  items: z.array(extractedBillItemSchema).min(1),
});

export type ExtractedBillItem = z.infer<typeof extractedBillItemSchema>;
export type ExtractedBill = z.infer<typeof extractedBillSchema>;

export type KnownSupplier = {
  id: number;
  name: string;
  gst_no: string | null;
  phone: string | null;
};

export type KnownMedicine = {
  id: number;
  name: string;
  gst_percent: number | null;
  hsn_code?: string | null;
  company?: string | null;
  unit_label?: string | null;
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
  /** Average past cost per piece and selling price per piece: tell a per-strip bill line from a per-tablet one. */
  avgPurchaseCost?: number | null;
  selling_price?: number | null;
};

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function normalizeGstin(value: string | null | undefined): string | null {
  const cleaned = (value ?? "").replace(/\s+/g, "").toUpperCase();
  return cleaned || null;
}

/** Extracts a valid 10-digit Indian mobile number; returns null for landlines like 02442-223216. */
export function extractIndianMobile(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

const SUPPLIER_NOISE = new Set([
  "m",
  "s",
  "ms",
  "pvt",
  "private",
  "ltd",
  "limited",
  "llp",
  "inc",
  "corp",
  "co",
  "company",
  "agency",
  "agencies",
  "distributor",
  "distributors",
  "pharma",
  "pharmaceutical",
  "pharmaceuticals",
  "medical",
  "medicals",
  "trader",
  "traders",
  "enterprise",
  "enterprises",
  "india",
]);

export function supplierNameKey(name: string): string {
  const tokens = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (tokens.length > 0 && (tokens[0] === "m" || tokens[0] === "ms")) {
    if (tokens[0] === "m" && tokens[1] === "s") tokens.splice(0, 2);
    else if (tokens[0] === "ms") tokens.splice(0, 1);
    else break;
  }
  const core = tokens.filter((t) => !SUPPLIER_NOISE.has(t));
  return (core.length > 0 ? core : tokens).join("");
}

export type SupplierMatchResult = {
  matchedSupplier: KnownSupplier | null;
  matchReason: "gstin" | "phone" | "name" | null;
  suggestedSupplier: KnownSupplier | null;
  gstinValid: boolean;
  extractedGstin: string | null;
  extractedMobile: string | null;
  /** True when the matched supplier has no gst_no on file and the bill has a valid GSTIN we can save. */
  canSaveGstinToMatched: boolean;
};

export function matchSupplierFromBill(
  extracted: ExtractedBill["supplier"],
  suppliers: KnownSupplier[],
): SupplierMatchResult {
  const extractedGstin = normalizeGstin(extracted.gstin);
  const gstinValid = extractedGstin ? isValidGSTIN(extractedGstin) : false;
  const extractedMobile = extractIndianMobile(extracted.phone);
  const extractedName = (extracted.name ?? "").trim();

  // 1. Primary: GSTIN exact match
  if (extractedGstin) {
    const byGstin = suppliers.find((s) => normalizeGstin(s.gst_no) === extractedGstin);
    if (byGstin) {
      return {
        matchedSupplier: byGstin,
        matchReason: "gstin",
        suggestedSupplier: null,
        gstinValid,
        extractedGstin,
        extractedMobile,
        canSaveGstinToMatched: false,
      };
    }
  }

  // 2. Secondary: 10-digit mobile match
  if (extractedMobile) {
    const byPhone = suppliers.find((s) => extractIndianMobile(s.phone) === extractedMobile);
    if (byPhone) {
      return {
        matchedSupplier: byPhone,
        matchReason: "phone",
        suggestedSupplier: null,
        gstinValid,
        extractedGstin,
        extractedMobile,
        canSaveGstinToMatched: Boolean(extractedGstin && gstinValid && !normalizeGstin(byPhone.gst_no)),
      };
    }
  }

  // 3. Fallback: normalized name key match
  if (extractedName) {
    const key = supplierNameKey(extractedName);
    if (key) {
      const byName = suppliers.find((s) => supplierNameKey(s.name) === key);
      if (byName) {
        return {
          matchedSupplier: byName,
          matchReason: "name",
          suggestedSupplier: null,
          gstinValid,
          extractedGstin,
          extractedMobile,
          canSaveGstinToMatched: Boolean(extractedGstin && gstinValid && !normalizeGstin(byName.gst_no)),
        };
      }
      // Close typo suggestion (never auto-selected)
      const near = suppliers.find((s) => {
        const sk = supplierNameKey(s.name);
        if (!sk || Math.min(sk.length, key.length) < 4) return false;
        const maxDist = Math.max(1, Math.floor(Math.max(sk.length, key.length) * 0.25));
        return editDistance(key, sk, maxDist) <= maxDist;
      });
      if (near) {
        return {
          matchedSupplier: null,
          matchReason: null,
          suggestedSupplier: near,
          gstinValid,
          extractedGstin,
          extractedMobile,
          canSaveGstinToMatched: false,
        };
      }
    }
  }

  return {
    matchedSupplier: null,
    matchReason: null,
    suggestedSupplier: null,
    gstinValid,
    extractedGstin,
    extractedMobile,
    canSaveGstinToMatched: false,
  };
}

export function normalizeMedicineKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function matchMedicineFromBill(rawName: string, medicines: KnownMedicine[]): KnownMedicine | null {
  const target = normalizeMedicineKey(rawName);
  if (!target) return null;
  const exact = medicines.find((m) => normalizeMedicineKey(m.name) === target);
  if (exact) return exact;

  const targetCompact = target.replace(/\s+/g, "");
  const compactExact = medicines.find((m) => normalizeMedicineKey(m.name).replace(/\s+/g, "") === targetCompact);
  if (compactExact) return compactExact;

  // Token overlap: match when all tokens of the shorter name appear in the longer name (at least 2 tokens)
  const targetTokens = target.split(" ").filter((t) => t.length >= 2);
  if (targetTokens.length >= 2) {
    let best: { med: KnownMedicine; score: number } | null = null;
    for (const m of medicines) {
      const mTokens = normalizeMedicineKey(m.name).split(" ").filter((t) => t.length >= 2);
      if (mTokens.length < 2) continue;
      const shared = targetTokens.filter((t) => mTokens.includes(t)).length;
      const minLen = Math.min(targetTokens.length, mTokens.length);
      if (shared === minLen && shared >= 2) {
        const score = shared / Math.max(targetTokens.length, mTokens.length);
        if (!best || score > best.score) best = { med: m, score };
      }
    }
    if (best && best.score >= 0.6) return best.med;
  }

  return null;
}

const VALID_GST_SLABS = [0, 5, 18] as const;

export function snapGstSlab(rawGst: number | null | undefined): { gst: 0 | 5 | 18; adjusted: boolean } {
  const val = Number(rawGst ?? 0);
  if (!Number.isFinite(val) || val <= 0) return { gst: 0, adjusted: val !== 0 };
  if (val === 5 || val === 18) return { gst: val, adjusted: false };
  // Snap to nearest valid slab (0, 5, 18) and flag for user review
  let nearest: 0 | 5 | 18 = 5;
  let bestDiff = Infinity;
  for (const slab of VALID_GST_SLABS) {
    const diff = Math.abs(val - slab);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = slab;
    }
  }
  return { gst: nearest, adjusted: true };
}

/** Normalizes YYYY-MM-DD, DD/MM/YYYY, or MM/YY (last day of month) to YYYY-MM-DD. */
export function normalizeBillDate(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${month}-${day}`;
  }

  const my = text.match(/^(\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const year = my[2].length === 2 ? 2000 + Number(my[2]) : Number(my[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }
  return "";
}

export function defaultOtcBatchNo(invoiceNumber: string | null | undefined): string {
  const cleaned = (invoiceNumber ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 12);
  return cleaned ? `NA-${cleaned}` : "NA";
}

export function defaultOtcExpiry(todayYmd: string, yearsAhead = 3): string {
  const m = todayYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "2029-12-31";
  const year = Number(m[1]) + yearsAhead;
  return `${year}-${m[2]}-${m[3]}`;
}

export type AnalyzedBillItem = ExtractedBillItem & {
  matchedMedicine: KnownMedicine | null;
  normalizedBatch: string;
  normalizedExpiry: string;
  snappedGst: 0 | 5 | 18;
  gstAdjusted: boolean;
  computedBaseAmount: number;
  mathMismatch: boolean;
  missingBatch: boolean;
  missingExpiry: boolean;
  /** Per strip/box or per piece (see lib/pack-text.ts); "ask" must be answered by the owner before Apply. */
  pack: PackDecision;
};

export type AnalyzedBill = {
  isGstInclusive: boolean;
  supplierMatch: SupplierMatchResult;
  normalizedInvoiceDate: string;
  items: AnalyzedBillItem[];
  mathMismatchCount: number;
  missingBatchCount: number;
  missingExpiryCount: number;
  wrongStoreWarning: boolean;
};

export function detectIsGstInclusive(bill: ExtractedBill): boolean {
  const lineSum = round2(
    bill.items.reduce(
      (sum, item) => sum + (item.lineAmount ?? round2(item.quantity * item.rate * (1 - (item.discountPercent ?? 0) / 100))),
      0,
    ),
  );
  const gross = bill.invoice.grossAmount;
  const net = bill.invoice.netAmount;
  const tax = bill.invoice.taxAmount ?? 0;

  if (gross != null && net != null && net - gross > 0.5 && Math.abs(lineSum - gross) <= 2) {
    return false;
  }
  if (tax > 0.5 && net != null && Math.abs(lineSum + tax - net) <= 2) {
    return false;
  }
  if (bill.invoice.isGstInclusive !== null && bill.invoice.isGstInclusive !== undefined) {
    return bill.invoice.isGstInclusive;
  }
  return true;
}

export function analyzeExtractedBill(input: {
  bill: ExtractedBill;
  suppliers: KnownSupplier[];
  medicines: KnownMedicine[];
  storeName?: string | null;
  storeGstin?: string | null;
}): AnalyzedBill {
  const { bill, suppliers, medicines, storeName, storeGstin } = input;
  const isGstInclusive = detectIsGstInclusive(bill);
  const supplierMatch = matchSupplierFromBill(bill.supplier, suppliers);
  const normalizedInvoiceDate = normalizeBillDate(bill.invoice.invoiceDate);

  const items: AnalyzedBillItem[] = bill.items.map((item) => {
    const matchedMedicine = matchMedicineFromBill(item.rawName, medicines);
    const normalizedBatch = (item.batchNo ?? "").trim();
    const normalizedExpiry = normalizeBillDate(item.expiryDate);
    const { gst: snappedGst, adjusted: gstAdjusted } = snapGstSlab(
      item.gstPercent ?? matchedMedicine?.gst_percent ?? 0,
    );
    const computedBaseAmount = round2(item.quantity * item.rate * (1 - (item.discountPercent ?? 0) / 100));
    const mathMismatch =
      item.lineAmount !== null &&
      item.lineAmount !== undefined &&
      Math.abs(computedBaseAmount - item.lineAmount) > 0.5;

    return {
      ...item,
      matchedMedicine,
      normalizedBatch,
      normalizedExpiry,
      snappedGst,
      gstAdjusted,
      computedBaseAmount,
      mathMismatch,
      missingBatch: normalizedBatch.length === 0,
      missingExpiry: normalizedExpiry.length === 0,
      pack: decidePackLine({ packText: item.packText, productName: item.rawName, rate: item.rate, mrp: item.mrp, medicine: matchedMedicine }),
    };
  });

  // Wrong-store guard: only warn when the bill clearly names a different store or GSTIN.
  let wrongStoreWarning = false;
  const billedGstin = normalizeGstin(bill.billedTo?.gstin);
  const myGstin = normalizeGstin(storeGstin);
  if (billedGstin && myGstin && billedGstin !== myGstin) {
    wrongStoreWarning = true;
  } else if (bill.billedTo?.name && storeName) {
    const bk = supplierNameKey(bill.billedTo.name);
    const sk = supplierNameKey(storeName);
    if (bk.length >= 5 && sk.length >= 5 && bk !== sk && !bk.includes(sk) && !sk.includes(bk)) {
      const dist = editDistance(bk, sk, 3);
      if (dist > 3) wrongStoreWarning = true;
    }
  }

  return {
    isGstInclusive,
    supplierMatch,
    normalizedInvoiceDate,
    items,
    mathMismatchCount: items.filter((i) => i.mathMismatch).length,
    missingBatchCount: items.filter((i) => i.missingBatch).length,
    missingExpiryCount: items.filter((i) => i.missingExpiry).length,
    wrongStoreWarning,
  };
}

export type ScanTotals = {
  /** Sum of line amounts as printed (or qty × rate − discount when a line has no amount). */
  itemsTotal: number;
  gstTotal: number;
  /** What the lines add up to, GST included — the number the owner compares with the paper. */
  ourTotal: number;
  billTotal: number | null;
  /** billTotal − ourTotal; null when the bill has no printed total. */
  difference: number | null;
  /** Within ₹1 (bills round the payable amount to the rupee). */
  matchesBill: boolean | null;
};

/** Adds up the scanned lines the way the paper bill does, so the review card can show "matches the bill ✓". */
export function computeScanTotals(bill: Pick<AnalyzedBill, "items" | "isGstInclusive">, billTotal: number | null | undefined): ScanTotals {
  let itemsTotal = 0;
  let gstTotal = 0;
  for (const item of bill.items) {
    const base = item.lineAmount ?? item.computedBaseAmount;
    // The printed rate is what the bill used; the snapped slab only differs when the bill shows an old 12%.
    const gst = item.gstPercent ?? item.snappedGst;
    itemsTotal += base;
    gstTotal += bill.isGstInclusive ? base - base / (1 + gst / 100) : (base * gst) / 100;
  }
  itemsTotal = round2(itemsTotal);
  gstTotal = round2(gstTotal);
  const ourTotal = bill.isGstInclusive ? itemsTotal : round2(itemsTotal + gstTotal);
  const printed = billTotal ?? null;
  const difference = printed == null ? null : round2(printed - ourTotal);
  return {
    itemsTotal,
    gstTotal,
    ourTotal,
    billTotal: printed,
    difference,
    matchesBill: difference == null ? null : Math.abs(difference) <= 1,
  };
}

/**
 * A bill line priced per strip/box for a medicine the store counts in tablets (secondary_pack_size = 10):
 * 5 strips @ ₹100 → 50 tablets @ ₹10, MRP per tablet too. Money is stored to 2 decimals, like the box calculator.
 */
export function convertPackLineToUnits(
  line: { quantity: number; freeQuantity: number; rate: number; mrp: number | null | undefined },
  packSize: number,
): { quantity: number; freeQuantity: number; unitCost: number; mrp: number | null } {
  const size = Math.max(1, Math.round(packSize));
  return {
    quantity: Math.round(line.quantity * size),
    freeQuantity: Math.round(line.freeQuantity * size),
    unitCost: round2(line.rate / size),
    mrp: line.mrp == null ? null : round2(line.mrp / size),
  };
}
