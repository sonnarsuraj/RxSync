/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/billing-cost.ts (below-cost per-unit math & customer last-rate selection).
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const bc = load("src/lib/billing-cost.ts");

// ---- Below-cost math, bill rates WITHOUT GST (sellingTaxable = unitPrice*(1-disc%)/(1+gst%) vs purchasePrice)
eq(
  "null or 0 cost -> no warning",
  [bc.computeBelowCostLine({ unitPrice: 50, discountPercent: 0, gstPercent: 5, quantity: 2, purchasePrice: null, costIncludesGst: false }).isBelowCost,
   bc.computeBelowCostLine({ unitPrice: 50, discountPercent: 0, gstPercent: 5, quantity: 2, purchasePrice: 0, costIncludesGst: false }).isBelowCost],
  [false, false],
);

// Cost = 100, selling 105 incl 5% GST -> taxable = 100 -> NOT below cost
eq(
  "exact break-even (105 incl 5% GST vs cost 100) -> not below cost",
  bc.computeBelowCostLine({ unitPrice: 105, discountPercent: 0, gstPercent: 5, quantity: 3, purchasePrice: 100, costIncludesGst: false }).isBelowCost,
  false,
);

// Cost = 100, selling 100 incl 5% GST -> taxable = 95.238 -> below cost by 4.76/unit
const loss1 = bc.computeBelowCostLine({ unitPrice: 100, discountPercent: 0, gstPercent: 5, quantity: 2, purchasePrice: 100, costIncludesGst: false });
eq("discount/GST pushes below cost", [loss1.isBelowCost, loss1.lossPerUnit, loss1.totalLoss], [true, 4.76, 9.52]);

// Discount pushes rate below cost: MRP/price 120 incl 18% GST, 20% disc -> 96 incl -> 81.36 taxable vs cost 90
const lossDisc = bc.computeBelowCostLine({ unitPrice: 120, discountPercent: 20, gstPercent: 18, quantity: 1, purchasePrice: 90, costIncludesGst: false });
eq("line discount pushes rate below cost", [lossDisc.isBelowCost, lossDisc.lossPerUnit], [true, 8.64]);

// Pack divisor (strip cost 100 / 10 tablets = 10 per tablet; selling at 9 excl 0% GST -> loss 1/tab)
const lossPack = bc.computeBelowCostLine({ unitPrice: 9, discountPercent: 0, gstPercent: 0, quantity: 5, purchasePrice: 100, packSize: 10, costIncludesGst: false });
eq("pack divisor divides purchasePrice", [lossPack.isBelowCost, lossPack.lossPerUnit, lossPack.totalLoss], [true, 1, 5]);

// Cart summary
eq(
  "summarizeBelowCostCart counts only below-cost lines",
  bc.summarizeBelowCostCart([
    { unitPrice: 100, discountPercent: 0, gstPercent: 5, quantity: 2, purchasePrice: 100, costIncludesGst: false },
    { unitPrice: 150, discountPercent: 0, gstPercent: 5, quantity: 4, purchasePrice: 100, costIncludesGst: false },
    { unitPrice: 9, discountPercent: 0, gstPercent: 0, quantity: 5, purchasePrice: 100, packSize: 10, costIncludesGst: false },
  ]),
  { count: 2, totalLoss: 14.52 },
);

// ---- Last customer rate selection (ignores cancelled, picks latest sale_date then saleId)
const picked = bc.pickLatestCustomerRates([
  { medicineId: 10, unitPrice: 45, saleDate: "2026-11-01T10:00:00Z", saleId: 1, status: "completed" },
  { medicineId: 10, unitPrice: 42, saleDate: "2026-11-12T10:00:00Z", saleId: 2, status: "completed" },
  { medicineId: 10, unitPrice: 30, saleDate: "2026-11-20T10:00:00Z", saleId: 3, status: "cancelled" },
  { medicineId: 20, unitPrice: 80, saleDate: "2026-11-05T10:00:00Z", saleId: 4, status: "completed" },
]);
eq("picks latest completed rate for med 10 (ignores cancelled)", picked.get(10), { unitPrice: 42, saleDate: "2026-11-12T10:00:00Z" });
eq("picks med 20 rate", picked.get(20), { unitPrice: 80, saleDate: "2026-11-05T10:00:00Z" });
eq("unknown med is undefined", picked.get(99), undefined);

// ---- Bill rates INCLUDING GST (the purchase form's default): compare GST-inclusive rates.
// Bought at 90 incl 12% GST, sold at 100 -> profit, must NOT warn (excl. comparison would wrongly say 89.29 < 90).
eq(
  "GST-inclusive cost: 90 bought, 100 sold -> not below cost",
  bc.computeBelowCostLine({ unitPrice: 100, discountPercent: 0, gstPercent: 12, quantity: 1, purchasePrice: 90, costIncludesGst: true }).isBelowCost,
  false,
);
eq(
  "unknown basis is treated as GST-inclusive",
  bc.computeBelowCostLine({ unitPrice: 100, discountPercent: 0, gstPercent: 12, quantity: 1, purchasePrice: 90 }).isBelowCost,
  false,
);
const lossIncl = bc.computeBelowCostLine({ unitPrice: 100, discountPercent: 15, gstPercent: 12, quantity: 2, purchasePrice: 90, costIncludesGst: true });
eq("GST-inclusive cost: 15% discount takes 100 to 85 < 90", [lossIncl.isBelowCost, lossIncl.lossPerUnit, lossIncl.totalLoss], [true, 5, 10]);

done();
