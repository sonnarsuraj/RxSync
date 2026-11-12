/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/daily-summary/split-modes.ts.   npm run test:daily-summary-split
const { load, makeEq } = require("./_accounts-load.cjs");
const { applySplitToModes } = load("src/lib/daily-summary/split-modes.ts");
const { eq, done } = makeEq();

const base = [
  { mode: "upi", count: 2, total: 1500 },
  { mode: "cash", count: 1, total: 500 },
];
eq("no split bills: unchanged", applySplitToModes(base, []), [
  { mode: "upi", count: 2, total: 1500 },
  { mode: "cash", count: 1, total: 500 },
]);
const one = applySplitToModes(base, [{ payment_mode: "upi", total: 1000, cash_portion: 400 }]);
eq("cash share moves out of UPI", one.find((m) => m.mode === "upi"), { mode: "upi", count: 2, total: 1100 });
eq("cash share lands in cash", one.find((m) => m.mode === "cash"), { mode: "cash", count: 2, total: 900 });
eq("grand total unchanged", one.reduce((s, m) => s + m.total, 0), 2000);
const noCashRow = applySplitToModes([{ mode: "upi", count: 1, total: 1000 }], [{ payment_mode: "upi", total: 1000, cash_portion: 250 }]);
eq("creates the cash row when missing", noCashRow, [
  { mode: "upi", count: 1, total: 750 },
  { mode: "cash", count: 1, total: 250 },
]);
const all = applySplitToModes([{ mode: "upi", count: 1, total: 300 }], [{ payment_mode: "upi", total: 300, cash_portion: 300 }]);
eq("fully-cash split leaves no UPI row", all, [{ mode: "cash", count: 1, total: 300 }]);
eq("non-split mode ignored", applySplitToModes(base, [{ payment_mode: "card", total: 100, cash_portion: 50 }]).length, 2);
const input = [{ mode: "upi", count: 1, total: 100 }];
applySplitToModes(input, [{ payment_mode: "upi", total: 100, cash_portion: 40 }]);
eq("input not mutated", input, [{ mode: "upi", count: 1, total: 100 }]);
done();
