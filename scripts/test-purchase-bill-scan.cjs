/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/purchase-bill-scan.ts (Sadhana Agencies real bill, supplier dedup, GST-exclusive detection, OTC defaults).
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const scan = load("src/lib/purchase-bill-scan.ts");

// ---- Date & GST normalization
eq("DD/MM/YYYY -> YYYY-MM-DD", scan.normalizeBillDate("04/12/2026"), "2026-12-04");
eq("MM/YY -> last day of month (02/30 -> 2030-02-28)", scan.normalizeBillDate("02/30"), "2030-02-28");
eq("MM/YY leap year (02/28 -> 2028-02-29)", scan.normalizeBillDate("02/28"), "2028-02-29");
eq("snapGstSlab keeps 0, 5, 18", [scan.snapGstSlab(0).gst, scan.snapGstSlab(5).gst, scan.snapGstSlab(18).gst], [0, 5, 18]);
eq("snapGstSlab snaps old 12% and flags", scan.snapGstSlab(12), { gst: 18, adjusted: true });

// ---- Landline vs Mobile
eq("landline 02442-223216 returns null (won't break phoneSchema)", scan.extractIndianMobile("02442-223216"), null);
eq("+91 mobile extracts 10 digits", scan.extractIndianMobile("+91 83809 18782"), "8380918782");

// ---- Supplier matching (GSTIN > Phone > Normalized Name > Typo suggestion)
const suppliers = [
  { id: 1, name: "Sadhana Agencies", gst_no: "27ABJPG5413D1Z1", phone: null },
  { id: 2, name: "Balaji Medical Distributors", gst_no: null, phone: "9876543210" },
];
const byGstin = scan.matchSupplierFromBill(
  { name: "M/s Sadhana Agency Pvt Ltd", gstin: "27abjpg5413d1z1", phone: "02442-223216" },
  suppliers,
);
eq("repeat bill matches by GSTIN even when name differs", [byGstin.matchedSupplier?.id, byGstin.matchReason, byGstin.gstinValid], [1, "gstin", true]);

const byPhone = scan.matchSupplierFromBill(
  { name: "Balaji Pharma", gstin: "27ABJPG5413D1Z1", phone: "+91 9876543210" },
  [{ id: 2, name: "Balaji Medical Distributors", gst_no: null, phone: "9876543210" }],
);
eq("matches by phone and offers to save valid GSTIN", [byPhone.matchedSupplier?.id, byPhone.matchReason, byPhone.canSaveGstinToMatched], [2, "phone", true]);

const byName = scan.matchSupplierFromBill(
  { name: "M/s BALAJI MEDICAL AGENCIES", gstin: null, phone: null },
  suppliers,
);
eq("matches by normalized name ignoring M/s and Agencies", [byName.matchedSupplier?.id, byName.matchReason], [2, "name"]);

const newAgency = scan.matchSupplierFromBill(
  { name: "Metro Healthcare", gstin: "27ABJPG5413D1Z1", phone: null },
  [{ id: 2, name: "Balaji Medical Distributors", gst_no: null, phone: "9876543210" }],
);
eq("unknown agency returns null so UI auto-creates it", [newAgency.matchedSupplier, newAgency.gstinValid], [null, true]);

// ---- Full Sadhana Agencies real bill fixture (GST-exclusive, 5 blank batch/exp, 8+2 free)
const sadhanaBill = {
  supplier: {
    name: "SADHANA AGENCIES",
    gstin: "27ABJPG5413D1Z1",
    phone: "02442-223216",
    address: "SADHANA COMPLEX, HIRALAL CHOWK, BEED",
    drugLicenseNo: "20B-MH-BEE-439/97",
  },
  billedTo: { name: "SAMRUDDHI MEDICAL & GENRAL STORE", gstin: null },
  invoice: {
    invoiceNumber: "SAB02463",
    invoiceDate: "04/12/2026",
    paymentMode: "cash",
    isGstInclusive: null,
    grossAmount: 2234.08,
    taxAmount: 193.0,
    netAmount: 2427.0,
  },
  items: [
    { rawName: "DETTOL LIQUID 60ML", hsnCode: "30049099", manufacturerCode: "RBI", packText: "60ML", batchNo: "WN1130", expiryDate: "02/30", mrp: 45.63, quantity: 6, freeQuantity: 0, rate: 38.12, discountPercent: 0, gstPercent: 5, lineAmount: 228.72 },
    { rawName: "DETTOL SOAP 3+1*75 GM (SC)", hsnCode: "3401", manufacturerCode: "RBI", packText: "3+1*", batchNo: null, expiryDate: null, mrp: 156.0, quantity: 2, freeQuantity: 0, rate: 137.56, discountPercent: 0, gstPercent: 5, lineAmount: 275.12 },
    { rawName: "HARPIC 200ML", hsnCode: "38089400", manufacturerCode: "RBI", packText: "200M", batchNo: null, expiryDate: null, mrp: 46.0, quantity: 6, freeQuantity: 0, rate: 35.44, discountPercent: 0, gstPercent: 18, lineAmount: 212.64 },
    { rawName: "KOHINOOR XTRATIME 10PCS", hsnCode: "40141010", manufacturerCode: "RBI", packText: "10PC", batchNo: null, expiryDate: null, mrp: 119.7, quantity: 8, freeQuantity: 2, rate: 99.75, discountPercent: 0, gstPercent: 0, lineAmount: 798.0 },
    { rawName: "VANISH LIQUID 180ML", hsnCode: "34022010", manufacturerCode: "RBI", packText: "180M", batchNo: null, expiryDate: null, mrp: 80.0, quantity: 2, freeQuantity: 0, rate: 61.63, discountPercent: 0, gstPercent: 18, lineAmount: 123.26 },
    { rawName: "VEET WAX STRIPS", hsnCode: "33079010", manufacturerCode: "RBI", packText: "1", batchNo: null, expiryDate: null, mrp: 129.0, quantity: 6, freeQuantity: 0, rate: 99.39, discountPercent: 0, gstPercent: 18, lineAmount: 596.34 },
  ],
};

const analysis = scan.analyzeExtractedBill({
  bill: sadhanaBill,
  suppliers: [],
  medicines: [{ id: 10, name: "Dettol Antiseptic Liquid 60ml", gst_percent: 5 }],
  storeName: "Samruddhi Medical & General Store",
  storeGstin: null,
});

eq("auto-detects GST-exclusive from Gross vs Net", analysis.isGstInclusive, false);
eq("normalizes invoice date DD/MM/YYYY", analysis.normalizedInvoiceDate, "2026-12-04");
eq("0 math mismatches on Sadhana Agencies bill", analysis.mathMismatchCount, 0);
eq("flags 5 blank batches and 5 blank expiries", [analysis.missingBatchCount, analysis.missingExpiryCount], [5, 5]);
eq("row 1 expiry 02/30 -> 2030-02-28", analysis.items[0].normalizedExpiry, "2030-02-28");
eq("wrongStoreWarning is false for Samruddhi Medical", analysis.wrongStoreWarning, false);
const totals = scan.computeScanTotals(analysis, sadhanaBill.invoice.netAmount);
eq("totals: goods 2234.08 + GST 193.00 = 2427.08", [totals.itemsTotal, totals.gstTotal, totals.ourTotal], [2234.08, 193.0, 2427.08]);
eq("totals: matches the printed 2427 within round-off", [totals.difference, totals.matchesBill], [-0.08, true]);
const missingLine = scan.computeScanTotals({ ...analysis, items: analysis.items.slice(1) }, sadhanaBill.invoice.netAmount);
eq("totals: a missed line shows as a difference", missingLine.matchesBill, false);
const inclusive = scan.computeScanTotals({ isGstInclusive: true, items: [{ lineAmount: 105, computedBaseAmount: 105, gstPercent: 5, snappedGst: 5 }] }, null);
eq("totals: GST-inclusive lines are not taxed again", [inclusive.ourTotal, inclusive.gstTotal, inclusive.matchesBill], [105, 5, null]);

// ---- Wrong-store guard + math mismatch detection
const badBill = {
  ...sadhanaBill,
  billedTo: { name: "Apollo Pharmacy Pune", gstin: "27AAAAA0000A1Z5" },
  items: [{ ...sadhanaBill.items[0], lineAmount: 999.0 }],
};
const badAnalysis = scan.analyzeExtractedBill({
  bill: badBill,
  suppliers: [],
  medicines: [],
  storeName: "Samruddhi Medical",
  storeGstin: "27BBBBB1111B1Z5",
});
eq("flags math mismatch when OCR lineAmount differs", badAnalysis.mathMismatchCount, 1);
eq("flags wrong store when billedTo GSTIN differs", badAnalysis.wrongStoreWarning, true);

// ---- Strip -> tablet conversion
eq("5 strips @ 100 (MRP 120) -> 50 tablets @ 10 (MRP 12)", scan.convertPackLineToUnits({ quantity: 5, freeQuantity: 1, rate: 100, mrp: 120 }, 10), { quantity: 50, freeQuantity: 10, unitCost: 10, mrp: 12 });
eq("rates round to 2 decimals like the box calculator", scan.convertPackLineToUnits({ quantity: 6, freeQuantity: 0, rate: 38.12, mrp: null }, 10), { quantity: 60, freeQuantity: 0, unitCost: 3.81, mrp: null });

// ---- OTC defaults
eq("defaultOtcBatchNo uses invoice #", scan.defaultOtcBatchNo("SAB02463"), "NA-SAB02463");
eq("defaultOtcExpiry adds 3 years", scan.defaultOtcExpiry("2026-12-07"), "2029-12-07");

done();
