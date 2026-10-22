/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/reorder.ts.   Run from the project root:   node scripts/test-reorder.cjs
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));
const src = fs.readFileSync(path.join(root, "src/lib/reorder.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const R = mod.exports;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

const now = new Date("2026-10-22T06:00:00Z");
const ago = (d) => new Date(now.getTime() - d * 86_400_000).toISOString();

eq("suggested: 3/day, lead 7 + safety 3, 10 on hand", R.suggestedOrderQty(3, 10, 7, 3), 20);
eq("suggested never negative", R.suggestedOrderQty(1, 100, 7, 3), 0);
eq("suggested rounds up", R.suggestedOrderQty(0.5, 0, 7, 3), 5);
eq("suggested rounds fractional up", R.suggestedOrderQty(0.34, 0, 7, 3), 4);
eq("suggested adds shortbook", R.suggestedOrderQty(1, 100, 7, 3, 6), 6);
eq("exact fit needs nothing", R.suggestedOrderQty(1, 10, 7, 3), 0);
eq("velocity prefers 30d", R.pickVelocity(2, 5), 2);
eq("velocity falls back to 60d", R.pickVelocity(0, 5), 5);
eq("days left", R.daysOfStockLeft(10, 2), 5);
eq("days left null with no sales", R.daysOfStockLeft(10, 0), null);

const meds = [
  { id: 1, name: "Paracetamol", unitLabel: "tab", onHand: 10, sellingPrice: 2, lastSupplierId: 7, lastRate: 1.2 },
  { id: 2, name: "Slow mover", unitLabel: "tab", onHand: 50, sellingPrice: 5, lastSupplierId: null, lastRate: null },
  { id: 3, name: "Zero sales, shortbook", unitLabel: "strip", onHand: 0, sellingPrice: 30, lastSupplierId: 8, lastRate: 20 },
];
const sales = [
  { medicineId: 1, quantity: 30, saleDate: ago(5) },
  { medicineId: 1, quantity: 60, saleDate: ago(40) },
  { medicineId: 1, quantity: 999, saleDate: ago(70) },
  { medicineId: 2, quantity: 3, saleDate: ago(20) },
  { medicineId: 1, quantity: 5, saleDate: new Date(now.getTime() + 86_400_000).toISOString() },
];
const sb = [
  { id: 11, medicineId: 3, itemName: "x", quantity: 4 },
  { id: 12, medicineId: null, itemName: "Free text thing", quantity: 2 },
];
const rows = R.buildReorderRows(meds, R.aggregateSales(sales, now), sb, 7, 3);
const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
eq("avg30 for med1", byKey["m:1"].avg30, 1);
eq("avg60 for med1 (30 + 60 sold)", byKey["m:1"].avg60, 1.5);
eq("med1 suggested = ceil(1*10-10)=0", byKey["m:1"].suggestedQty, 0);
eq("med1 days left", byKey["m:1"].daysLeft, 10);
eq("med2 suggested = 0 (plenty)", byKey["m:2"].suggestedQty, 0);
eq("med3 suggested = shortbook only", byKey["m:3"].suggestedQty, 4);
eq("free-text row", [byKey["s:12"].name, byKey["s:12"].suggestedQty, byKey["s:12"].medicineId], ["Free text thing", 2, null]);

const rows2 = R.buildReorderRows(meds, R.aggregateSales(sales, now), sb, 14, 3);
eq("editable lead time changes suggestion", rows2.find((r) => r.key === "m:1").suggestedQty, 7);

const names = { 7: "Zed Pharma", 8: "Alpha Drugs" };
const groups = R.groupBySupplier(rows2, true, (id) => names[id]);
eq("groups only needed, unassigned last", groups.map((g) => [g.supplierId, g.rows.map((r) => r.key)]), [[8, ["m:3"]], [7, ["m:1"]], [null, ["s:12"]]]);
eq("all rows when not filtered", R.groupBySupplier(rows2, false, (id) => names[id]).reduce((n, g) => n + g.rows.length, 0), 4);

eq("transition draft->sent", R.canTransition("draft", "sent"), true);
eq("transition draft->received blocked", R.canTransition("draft", "received"), false);
eq("transition received->cancelled blocked", R.canTransition("received", "cancelled"), false);
eq("po number empty", R.nextPoNumber([]), "PO-0001");
eq("po number next", R.nextPoNumber(["PO-0003", "PO-0012", "junk", "PO-7"]), "PO-0013");
eq("status none received", R.statusAfterReceive([{ orderedQty: 5, receivedQty: 0 }]), "sent");
eq("status partial", R.statusAfterReceive([{ orderedQty: 5, receivedQty: 5 }, { orderedQty: 4, receivedQty: 1 }]), "partial");
eq("status received (excess ok)", R.statusAfterReceive([{ orderedQty: 5, receivedQty: 6 }, { orderedQty: 4, receivedQty: 4 }]), "received");
eq("totals", R.poTotals([{ itemName: "a", orderedQty: 10, receivedQty: 4, rate: 2.5 }, { itemName: "b", orderedQty: 2, receivedQty: 0, rate: null }]),
  { ordered: 12, received: 4, pending: 8, amount: 25, unknownRates: 1 });
eq("variance short", R.lineVariance({ orderedQty: 10, receivedQty: 7 }), -3);
const text = R.buildPoText({ storeName: "S", poNumber: "PO-0001", supplierName: "Sup", dateLabel: "22 Oct", expectedLabel: null,
  lines: [{ itemName: "A", orderedQty: 10, receivedQty: 0, rate: null }], notes: null,
  labels: { title: "Purchase order", to: "To", date: "Date", expected: "Expected", notes: "Notes", thanks: "Thank you" } });
eq("po text", text, "*Purchase order PO-0001*\nS\nTo: Sup\nDate: 22 Oct\n\n1. A - 10\n\nThank you");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
