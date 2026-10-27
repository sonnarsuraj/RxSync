/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/opening-stock.ts.   Run: node scripts/test-opening-stock.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const o = load("src/lib/opening-stock.ts");

eq("YYYY-MM -> month end", o.monthEnd("2027-03"), "2027-03-31");
eq("MM/YYYY -> month end", o.monthEnd("03/2027"), "2027-03-31");
eq("MM/YY -> month end", o.monthEnd("3/27"), "2027-03-31");
eq("leap February", o.monthEnd("2028-02"), "2028-02-29");
eq("non-leap February", o.monthEnd("2027-02"), "2027-02-28");
eq("December", o.monthEnd("12/2026"), "2026-12-31");
eq("month 13 refused", o.monthEnd("2027-13"), null);
eq("month 0 refused", o.monthEnd("0/2027"), null);
eq("garbage refused", o.monthEnd("soon"), null);
eq("empty refused", o.monthEnd(""), null);
eq("batch number", o.openingBatchNo("2026-10-23"), "OPENING-20261023");

const today = "2026-10-23";
const ok = (row, fb, cost = true) => o.cleanOpeningRow(row, fb, today, cost);
eq("good row", ok({ medicineId: 1, quantity: 30, mrp: 25.5, cost: 18, expiry: "2027-06" }), { ok: true, row: { medicineId: 1, quantity: 30, mrp: 25.5, cost: 18, expiryDate: "2027-06-30" } });
eq("falls back to the sheet expiry", ok({ medicineId: 1, quantity: 5, mrp: 10 }, "2028-01").row.expiryDate, "2028-01-31");
eq("own expiry beats the sheet expiry", ok({ medicineId: 1, quantity: 5, mrp: 10, expiry: "2027-05" }, "2028-01").row.expiryDate, "2027-05-31");
eq("no expiry anywhere", ok({ medicineId: 1, quantity: 5, mrp: 10 }), { ok: false, problem: "badExpiry" });
eq("this month is still sellable", ok({ medicineId: 1, quantity: 5, mrp: 10, expiry: "2026-10" }).ok, true);
eq("last month is expired", ok({ medicineId: 1, quantity: 5, mrp: 10, expiry: "2026-09" }), { ok: false, problem: "expired" });
eq("zero quantity", ok({ medicineId: 1, quantity: 0, mrp: 10, expiry: "2027-01" }), { ok: false, problem: "badQuantity" });
eq("fractional quantity", ok({ medicineId: 1, quantity: 2.5, mrp: 10, expiry: "2027-01" }), { ok: false, problem: "badQuantity" });
eq("negative price", ok({ medicineId: 1, quantity: 5, mrp: -1, expiry: "2027-01" }), { ok: false, problem: "badPrice" });
eq("zero MRP is refused (would sell at no price)", ok({ medicineId: 1, quantity: 5, mrp: 0, expiry: "2027-01" }), { ok: false, problem: "badPrice" });
eq("NaN price", ok({ medicineId: 1, quantity: 5, mrp: NaN, expiry: "2027-01" }), { ok: false, problem: "badPrice" });
eq("cost is ignored when the role cannot set it", ok({ medicineId: 1, quantity: 5, mrp: 10, cost: 9, expiry: "2027-01" }, undefined, false).row.cost, 0);
eq("blank cost means 0", ok({ medicineId: 1, quantity: 5, mrp: 10, cost: undefined, expiry: "2027-01" }).row.cost, 0);

done();
