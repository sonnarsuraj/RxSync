/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/stock-insights.ts. Run from the project root:   node scripts/test-stock-insights.cjs
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));

const src = fs.readFileSync(path.join(root, "src/lib/stock-insights.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const m = mod.exports;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// IST midnight of 2026-10-22 = 2026-10-21T18:30:00Z
const now = new Date("2026-10-22T05:00:00Z");
eq("istDateKey day", m.istDateKey("2026-10-22T05:00:00Z"), "2026-10-22");
eq("istDateKey rolls at 18:30Z", m.istDateKey("2026-10-21T18:30:00Z"), "2026-10-22");
eq("istDateKey before roll", m.istDateKey("2026-10-21T18:29:00Z"), "2026-10-21");
eq("dayDiff", m.dayDiff("2026-10-01", "2026-10-22"), 21);
eq("dayDiff negative", m.dayDiff("2026-10-22", "2026-10-20"), -2);
eq("istDaysAgoStart(0) is IST midnight", m.istDaysAgoStart(0, now).toISOString(), "2026-10-21T18:30:00.000Z");
eq("istDaysAgoStart(90)", m.istDaysAgoStart(90, now).toISOString(), "2026-07-23T18:30:00.000Z");

// ---- dead stock
const meds = [
  { id: 1, name: "Old", selling_price: 10 },
  { id: 2, name: "Fresh", selling_price: 20 },
  { id: 3, name: "NoStock", selling_price: 5 },
  { id: 4, name: "Never", selling_price: 100 },
  { id: 5, name: "Edge60", selling_price: 1 },
];
const batches = [
  { medicine_id: 1, quantity_on_hand: 10, purchase_price: 6 },
  { medicine_id: 1, quantity_on_hand: 5, purchase_price: 4 },
  { medicine_id: 2, quantity_on_hand: 3, purchase_price: 15 },
  { medicine_id: 3, quantity_on_hand: 0, purchase_price: 5 },
  { medicine_id: 4, quantity_on_hand: 2, purchase_price: 70 },
  { medicine_id: 5, quantity_on_hand: 7, purchase_price: 1 },
];
const last = new Map([[1, "2026-08-01T10:00:00Z"], [2, "2026-10-20T10:00:00Z"], [5, "2026-08-23T10:00:00Z"]]);
let d = m.buildDeadStock({ medicines: meds, batches, lastSoldByMedicine: last, days: 60, useCost: true, now });
eq("dead: ids by value desc", d.rows.map((r) => r.id), [4, 1, 5]);
eq("dead: idle days", d.rows.map((r) => r.idleDays), [null, 82, 60]);
eq("dead: cost value", d.rows.map((r) => r.value), [140, 80, 7]);
eq("dead: total", d.totalValue, 227);
d = m.buildDeadStock({ medicines: meds, batches, lastSoldByMedicine: last, days: 60, useCost: false, now });
eq("dead: selling value when cost hidden", d.rows.map((r) => r.value), [200, 150, 7]);
d = m.buildDeadStock({ medicines: meds, batches, lastSoldByMedicine: last, days: 90, useCost: true, now });
eq("dead: 90 days drops the 82-day item", d.rows.map((r) => r.id), [4]);
d = m.buildDeadStock({ medicines: meds, batches: [{ medicine_id: 1, quantity_on_hand: 4, purchase_price: null }], lastSoldByMedicine: new Map(), days: 30, useCost: true, now });
eq("dead: masked cost falls back to selling", [d.rows[0].value, d.rows[0].costValue], [40, null]);

// ---- ABC
const items = [
  { id: 1, name: "a", value: 500 },
  { id: 2, name: "b", value: 300 },
  { id: 3, name: "c", value: 100 },
  { id: 4, name: "d", value: 60 },
  { id: 5, name: "e", value: 40 },
  { id: 6, name: "zero", value: 0 },
];
const abc = m.classifyAbc(items);
eq("abc total", abc.total, 1000);
eq("abc drops zero", abc.rows.length, 5);
eq("abc classes", abc.rows.map((r) => r.cls), ["A", "A", "B", "B", "C"]);
eq("abc cumulative", abc.rows.map((r) => Math.round(r.cumulativeShare * 100)), [50, 80, 90, 96, 100]);
const sum = m.abcSummary(abc.rows);
eq("abc summary counts", [sum.A.count, sum.B.count, sum.C.count], [2, 2, 1]);
eq("abc summary share", [sum.A.share, sum.B.share, sum.C.share], [0.8, 0.16, 0.04]);
eq("abc single item is A", m.classifyAbc([{ id: 1, name: "x", value: 5 }]).rows[0].cls, "A");
eq("abc empty", m.classifyAbc([]).rows.length, 0);

// ---- valuation
const lines = [
  { medicineId: 1, name: "P", company: "Cipla", category: "Tablet", qty: 10, sellingPrice: 12, purchasePrice: 8 },
  { medicineId: 1, name: "P", company: "Cipla", category: "Tablet", qty: 5, sellingPrice: 12, purchasePrice: 9 },
  { medicineId: 2, name: "Q", company: null, category: null, qty: 2, sellingPrice: 100, purchasePrice: 60 },
  { medicineId: 3, name: "Z", company: "Cipla", category: "Syrup", qty: 0, sellingPrice: 1, purchasePrice: 1 },
];
const v = m.buildValuation(lines);
eq("val cost", v.totalCost, 10 * 8 + 5 * 9 + 2 * 60);
eq("val selling", v.totalSelling, 15 * 12 + 200);
eq("val margin", v.potentialMargin, 380 - 245);
eq("val items", v.itemCount, 2);
eq("val by company", v.byCompany.map((g) => [g.key, g.cost, g.selling]), [["Cipla", 125, 180], ["Unspecified", 120, 200]]);
eq("val by category", v.byCategory.map((g) => g.key), ["Tablet", "Uncategorised"]);
eq("val top order", v.top.map((t) => t.medicineId), [1, 2].sort((a, b) => (a === 1 ? 125 : 120) < (b === 1 ? 125 : 120) ? 1 : -1));
const vm = m.buildValuation(lines.map((l) => ({ ...l, purchasePrice: null })));
eq("val cost hidden", [vm.totalCost, vm.potentialMargin, vm.totalSelling], [null, null, 380]);

// ---- markdown
eq("tier 30", m.markdownTier(30), 40);
eq("tier 31", m.markdownTier(31), 25);
eq("tier 60", m.markdownTier(60), 25);
eq("tier 61", m.markdownTier(61), 15);
eq("tier 90", m.markdownTier(90), 15);
eq("tier 91", m.markdownTier(91), 10);
eq("suggest plain", m.suggestMarkdown({ sellingPrice: 100, cost: 50, daysLeft: 20 }), { tierPct: 40, price: 60, effectivePct: 40, costFloor: "ok" });
eq("suggest floored at cost", m.suggestMarkdown({ sellingPrice: 100, cost: 80, daysLeft: 20 }), { tierPct: 40, price: 80, effectivePct: 20, costFloor: "applied" });
eq("suggest cost above shelf keeps shelf", m.suggestMarkdown({ sellingPrice: 100, cost: 120, daysLeft: 20 }).price, 100);
eq("suggest cost hidden", m.suggestMarkdown({ sellingPrice: 100, cost: null, daysLeft: 20 }).costFloor, "unknown");
const eb = (id, expiry, qty, cost) => ({ batchId: id, medicineId: id, name: `m${id}`, batchNo: `B${id}`, expiry, qty, sellingPrice: 100, cost });
const mk = m.buildExpiryMarkdown([eb(1, "2026-10-22", 5, 50), eb(2, "2026-10-23", 5, 50), eb(3, "2027-02-19", 2, 50), eb(4, "2027-02-20", 2, 50), eb(5, "2026-12-01", 0, 50), eb(6, "2026-11-20", 10, 50)], now);
eq("markdown window (today and >120d excluded)", mk.rows.map((r) => r.batchId), [2, 6, 3]);
eq("markdown days", mk.rows.map((r) => r.daysLeft), [1, 29, 120]);
eq("markdown recovery", mk.rows.map((r) => r.recovery), [300, 600, 180]);
eq("markdown totals", [mk.totalRecovery, mk.totalAtSelling, mk.totalAtCost, mk.units], [1080, 1700, 850, 17]);

// ---- csv
eq("csv escape", m.toCsv(["a", "b"], [["x\"y", 3], ["=SUM(A1)", null]]), '"a","b"\r\n"x""y","3"\r\n"\t=SUM(A1)",""');

// ---- regression: medicines that sold inside the window are never dead, even with no older sale on record
d = m.buildDeadStock({ medicines: meds, batches, lastSoldByMedicine: new Map(), soldRecently: new Set([1, 2, 5]), days: 60, useCost: true, now });
eq("dead: sold-recently medicines are excluded", d.rows.map((r) => r.id), [4]);
d = m.buildDeadStock({ medicines: meds, batches, lastSoldByMedicine: new Map(), days: 60, useCost: true, now });
eq("dead: without soldRecently, unknown history counts as never sold (old behaviour)", d.rows.map((r) => r.id), [4, 1, 2, 5]);
// ---- regression: negative numbers stay numbers in CSV, formula-looking text still gets the guard
eq("csv: negative number string is not tab-prefixed", m.csvCell("-9960.00"), '"-9960.00"');
eq("csv: negative number is not tab-prefixed", m.csvCell(-5), '"-5"');
eq("csv: -cmd text is guarded", m.csvCell("-cmd|x"), '"\t-cmd|x"');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
