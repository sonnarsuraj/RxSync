/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/dashboard-counter.ts (the dashboard's Today's Counter maths).
// Run from the project root:   npm run test:dashboard-counter
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));

const loadTs = (rel, requireShim) => {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, requireShim ?? require);
  return mod.exports;
};
const split = loadTs("src/lib/payment-split.ts");
const { summarizeCounter, percentChange, expectedDrawerCash, countedTotal, DENOMINATIONS } = loadTs("src/lib/dashboard-counter.ts", (id) =>
  id === "./payment-split" ? split : require(id),
);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// One cash bill, one UPI bill, one card bill, one credit bill part-paid in cash, one fully on credit.
const s = summarizeCounter([
  { total: 100, amount_paid: 100, payment_mode: "cash" },
  { total: "250.50", amount_paid: "250.50", payment_mode: "upi" },
  { total: 80, amount_paid: 80, payment_mode: "card" },
  { total: 400, amount_paid: 150, payment_mode: "credit" },
  { total: 60, amount_paid: 0, payment_mode: "credit" },
]);
eq("bill count", s.billCount, 5);
eq("total sales includes the credit part", s.totalSales, 890.5);
eq("cash = cash bill + the part paid up front on credit", s.cash, 250);
eq("upi", s.upi, 250.5);
eq("card", s.card, 80);
eq("on credit = unpaid rest", s.onCredit, 310);
eq("collected + on credit = total", s.cash + s.upi + s.card + s.onCredit, 890.5);
eq("upi bill count", s.upiBills, 1);
eq("average bill", s.averageBill, 178.1);

const over = summarizeCounter([{ total: 100, amount_paid: 500, payment_mode: "cash" }]);
eq("amount_paid above the total is capped at the bill", [over.cash, over.onCredit], [100, 0]);
const neg = summarizeCounter([{ total: 100, amount_paid: -20, payment_mode: "credit" }]);
eq("negative amount_paid counts as nothing collected", [neg.cash, neg.onCredit], [0, 100]);
eq("no sales", summarizeCounter([]), { billCount: 0, totalSales: 0, cash: 0, upi: 0, card: 0, onCredit: 0, upiBills: 0, averageBill: 0 });

eq("percentChange up", percentChange(1500, 1000), 50);
eq("percentChange down", percentChange(750, 1000), -25);
eq("percentChange rounds to 1 decimal", percentChange(1234, 1000), 23.4);
eq("percentChange with no yesterday is null", percentChange(500, 0), null);

eq("expected cash", expectedDrawerCash({ openingFloat: 2000, cashSales: 5210, cashRefunds: 100, cashExpenses: 310, udhaarCollectedInCash: 0 }), 6800);
eq("expected cash with udhaar taken in cash", expectedDrawerCash({ openingFloat: 0, cashSales: 1000, cashRefunds: 0, cashExpenses: 0, udhaarCollectedInCash: 250.25 }), 1250.25);

eq("denominations are largest first", [...DENOMINATIONS], [500, 200, 100, 50, 20, 10]);
eq("counted total", countedTotal({ 500: 2, 100: 3, 10: 4 }, 35.5), 1375.5);
eq("counted ignores negatives and fractions", countedTotal({ 500: -1, 200: 1.9 }, -5), 200);
eq("nothing counted", countedTotal({}, 0), 0);

// ---- split payment (UPI bill with part taken in cash) and the shared collection rule
const sp = summarizeCounter([{ total: 537.7, amount_paid: 537.7, payment_mode: "upi", cash_portion: 37.7 }]);
eq("split bill: cash part counts as cash, the rest as UPI", [sp.cash, sp.upi, sp.upiBills], [37.7, 500, 1]);
const spCap = summarizeCounter([{ total: 100, amount_paid: 60, payment_mode: "upi", cash_portion: 90 }]);
eq("split cash part can never exceed what was collected", [spCap.cash, spCap.upi, spCap.onCredit], [60, 0, 40]);
const spOnly = summarizeCounter([{ total: 200, amount_paid: 200, payment_mode: "upi", cash_portion: 200 }]);
eq("a 'split' that is all cash has no UPI bill", [spOnly.cash, spOnly.upi, spOnly.upiBills], [200, 0, 0]);
const plainUpi = summarizeCounter([{ total: 200, amount_paid: 200, payment_mode: "upi", cash_portion: null }]);
eq("an ordinary UPI bill is untouched", [plainUpi.cash, plainUpi.upi, plainUpi.upiBills], [0, 200, 1]);
eq("collectedByMode: cash bill", split.collectedByMode({ total: 538, amount_paid: 538, payment_mode: "cash" }), { cash: 538, upi: 0, card: 0, credit: 0 });
eq("collectedByMode: part-paid credit bill", split.collectedByMode({ total: 538, amount_paid: 500, payment_mode: "credit" }), { cash: 500, upi: 0, card: 0, credit: 38 });
eq("paymentModeLabel: split", split.paymentModeLabel({ payment_mode: "upi", cash_portion: 37.7 }), "cash + upi");
eq("paymentModeLabel: plain upi / cash", [split.paymentModeLabel({ payment_mode: "upi", cash_portion: null }), split.paymentModeLabel({ payment_mode: "cash" })], ["upi", "cash"]);
eq("splitBucket: apportions a bill amount", split.splitBucket({ total: 537.7, amount_paid: 537.7, payment_mode: "upi", cash_portion: 37.7 }, 537.7), { cash: 37.7, upi: 500 });
eq("splitBucket: null for a non-split bill", split.splitBucket({ total: 100, amount_paid: 100, payment_mode: "upi" }, 100), null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
