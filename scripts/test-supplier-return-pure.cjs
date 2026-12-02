/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/supplier-return.ts (Return to Supplier grouping and default credit).   Run: node scripts/test-supplier-return-pure.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const r = load("src/lib/supplier-return.ts");

eq("default credit = cost + GST (40 at 5% = 42)", r.defaultUnitCredit(40, 5), 42);
eq("rounded to paise (33.33 at 12% = 37.33)", r.defaultUnitCredit(33.33, 12), 37.33);
eq("no recorded cost -> no default", r.defaultUnitCredit(null, 5), null);
eq("numeric strings from the API work", r.defaultUnitCredit("20", "5"), 21);

eq("past expiry -> expired", r.classifyBatch(-1, true), "expired");
eq("expires today -> near expiry, not expired", r.classifyBatch(0, true), "near_expiry");
eq("within 90 days -> near expiry", r.classifyBatch(90, false), "near_expiry");
eq("91 days and not sold -> non-moving", r.classifyBatch(91, false), "non_moving");
eq("selling and far from expiry -> other", r.classifyBatch(300, true), "other");
eq("expired wins over not-selling", r.classifyBatch(-5, false), "expired");
eq("unknown expiry and not sold -> non-moving", r.classifyBatch(null, false), "non_moving");

eq("days to expiry (India dates)", [r.daysBetween("2026-12-02", "2026-12-01"), r.daysBetween("2026-12-02", "2027-03-02"), r.daysBetween("2026-12-02", null)], [-1, 90, null]);

const c = r.buildCandidates({
  today: "2026-12-02",
  batches: [
    { id: 1, medicine_id: 10, batch_no: "Z1", expiry_date: "2026-11-01", quantity_on_hand: 5, purchase_price: 40 },
    { id: 2, medicine_id: 11, batch_no: "A1", expiry_date: "2027-12-01", quantity_on_hand: 0, purchase_price: 10 },
    { id: 3, medicine_id: 12, batch_no: "B1", expiry_date: "2027-03-01", quantity_on_hand: 7, purchase_price: 10 },
    { id: 4, medicine_id: 13, batch_no: null, expiry_date: null, quantity_on_hand: 2, purchase_price: null },
  ],
  medicines: new Map([[10, { name: "Zeta", gst: 5, company: "AYULAB" }], [11, { name: "Alpha", gst: 5, company: null }], [12, { name: "Beta", gst: 12, company: null }], [13, { name: "Gamma", gst: 5, company: null }]]),
  soldMedicineIds: new Set([12]),
  supplierByBatch: new Map([[3, 55]]),
  lastSupplierByMedicine: new Map([[10, 77], [12, 99]]),
});
eq("the batch's own supplier beats the medicine's last supplier", c[1].lastSupplierId, 55);
eq("empty batches are not offered", c.map((x) => x.batchId).includes(2), false);
eq("ordered by expiry, soonest first, unknown last", c.map((x) => x.batchId), [1, 3, 4]);
eq("categories", c.map((x) => x.category), ["expired", "near_expiry", "non_moving"]);
eq("credit and supplier carried", [c[0].unitCredit, c[0].lastSupplierId, c[0].company], [42, 77, "AYULAB"]);
eq("no cost -> null credit", c[2].unitCredit, null);
eq("line credit to paise", r.lineCredit(3, 18.5), 55.5);
eq("line credit avoids float drift (7 × 0.1)", r.lineCredit(7, 0.1), 0.7);
done();
