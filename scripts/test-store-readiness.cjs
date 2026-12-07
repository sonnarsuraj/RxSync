/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/store-readiness.ts (owner store readiness checklist mapping).
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const sr = load("src/lib/store-readiness.ts");

const partial = sr.computeStoreReadiness({
  hasGstinOrDl: true,
  hasAddress: false,
  hasPaperSizeChosen: true,
  stockedMedicineCount: 5,
  missingPriceCount: 2,
  supplierCount: 1,
  staffCount: 0,
  hasPhoneOrWhatsapp: true,
});
eq("partial readiness counts 3 of 7 done", [partial.doneCount, partial.totalCount, partial.allDone], [3, 7, false]);

const full = sr.computeStoreReadiness({
  hasGstinOrDl: true,
  hasAddress: true,
  hasPaperSizeChosen: true,
  stockedMedicineCount: 10,
  missingPriceCount: 0,
  supplierCount: 1,
  staffCount: 1,
  hasPhoneOrWhatsapp: true,
});
eq("full readiness counts 7 of 7 done", [full.doneCount, full.totalCount, full.allDone], [7, 7, true]);

done();
