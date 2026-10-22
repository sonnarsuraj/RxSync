/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/ageing.ts.   Run: node scripts/test-ageing.cjs
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));
const src = fs.readFileSync(path.join(root, "src/lib/ageing.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { computeAgeing, summariseBuckets, bucketForDays, defaulterScore } = mod.exports;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// "now" = 2026-10-22 noon IST
const now = new Date("2026-10-22T06:30:00Z");
const daysAgo = (n) => new Date(now.getTime() - n * 86400000).toISOString();

eq("no rows", computeAgeing([], now).days, null);
eq("no rows bucket", computeAgeing([], now).bucket, null);

// single credit sale, unpaid
let a = computeAgeing([{ id: 1, amount: 500, created_at: daysAgo(10) }], now);
eq("single sale age", a.days, 10);
eq("single sale bucket", a.bucket, "b0_30");
eq("single sale open", a.openAmount, 500);

// bucket edges
eq("30 days", bucketForDays(30), "b0_30");
eq("31 days", bucketForDays(31), "b31_60");
eq("60 days", bucketForDays(60), "b31_60");
eq("61 days", bucketForDays(61), "b61_90");
eq("90 days", bucketForDays(90), "b61_90");
eq("91 days", bucketForDays(91), "b90_plus");

// partial payment clears the oldest first: 100 (80d ago) + 200 (20d ago), paid 100 -> oldest is now the 200 lot (20d)
a = computeAgeing([
  { id: 1, amount: 100, created_at: daysAgo(80) },
  { id: 2, amount: 200, created_at: daysAgo(20) },
  { id: 3, amount: -100, created_at: daysAgo(5) },
], now);
eq("FIFO oldest cleared", a.days, 20);
eq("FIFO open amount", a.openAmount, 200);

// partial payment of part of the oldest lot: oldest stays oldest
a = computeAgeing([
  { id: 1, amount: 100, created_at: daysAgo(80) },
  { id: 2, amount: 200, created_at: daysAgo(20) },
  { id: 3, amount: -40, created_at: daysAgo(5) },
], now);
eq("partial payment keeps oldest age", a.days, 80);
eq("partial payment bucket", a.bucket, "b61_90");
eq("partial open amount", a.openAmount, 260);

// payment spanning two lots
a = computeAgeing([
  { id: 1, amount: 100, created_at: daysAgo(100) },
  { id: 2, amount: 100, created_at: daysAgo(50) },
  { id: 3, amount: 100, created_at: daysAgo(3) },
  { id: 4, amount: -150, created_at: daysAgo(2) },
], now);
eq("spanning payment: oldest left is the 50d lot", a.days, 50);
eq("spanning payment: open", a.openAmount, 150);
eq("spanning lots", a.lots.map((l) => l.amount), [50, 100]);

// fully paid
a = computeAgeing([
  { id: 1, amount: 100, created_at: daysAgo(40) },
  { id: 2, amount: -100, created_at: daysAgo(1) },
], now);
eq("zero balance days", a.days, null);
eq("zero balance open", a.openAmount, 0);
eq("zero balance bucket", a.bucket, null);

// advance first, then a smaller sale is fully covered
a = computeAgeing([
  { id: 1, amount: -300, created_at: daysAgo(30) },
  { id: 2, amount: 100, created_at: daysAgo(10) },
], now);
eq("advance covers later sale", a.openAmount, 0);
eq("advance covers: no age", a.days, null);

// advance partly covers a bigger sale: remainder is dated with the sale
a = computeAgeing([
  { id: 1, amount: -50, created_at: daysAgo(30) },
  { id: 2, amount: 120, created_at: daysAgo(10) },
], now);
eq("advance partly covers", a.openAmount, 70);
eq("advance partly covers age", a.days, 10);

// advance left over, nothing owed
a = computeAgeing([{ id: 1, amount: -80, created_at: daysAgo(3) }], now);
eq("pure advance reported", a.advance, 80);
eq("pure advance owes nothing", a.openAmount, 0);

// opening balance: dated the import day, flagged
a = computeAgeing([
  { id: 1, amount: 1000, created_at: daysAgo(95), is_opening: true },
  { id: 2, amount: 50, created_at: daysAgo(2) },
], now);
eq("opening balance age", a.days, 95);
eq("opening balance flagged", a.oldestIsOpening, true);
eq("opening bucket", a.bucket, "b90_plus");
// once the opening lot is paid the flag drops
a = computeAgeing([
  { id: 1, amount: 1000, created_at: daysAgo(95), is_opening: true },
  { id: 2, amount: 50, created_at: daysAgo(2) },
  { id: 3, amount: -1000, created_at: daysAgo(1) },
], now);
eq("opening paid off -> newer lot", a.days, 2);
eq("opening paid off -> not flagged", a.oldestIsOpening, false);

// unsorted input + same-instant tie-break by id
a = computeAgeing([
  { id: 3, amount: -100, created_at: daysAgo(5) },
  { id: 2, amount: 200, created_at: daysAgo(20) },
  { id: 1, amount: 100, created_at: daysAgo(80) },
], now);
eq("input order does not matter", a.days, 20);

// numeric strings (PostgREST numeric) and float noise
a = computeAgeing([
  { id: 1, amount: "0.10", created_at: daysAgo(4) },
  { id: 2, amount: "0.20", created_at: daysAgo(3) },
  { id: 3, amount: "-0.30", created_at: daysAgo(2) },
], now);
eq("float noise settles to zero", a.openAmount, 0);

// IST day boundary: 23:00 IST yesterday is 1 day ago at 00:30 IST today
const justAfterMidnight = new Date("2026-10-21T19:00:00Z"); // 00:30 IST on the 22nd
a = computeAgeing([{ id: 1, amount: 10, created_at: "2026-10-21T17:30:00Z" }], justAfterMidnight); // 23:00 IST on the 21st
eq("IST day boundary", a.days, 1);

// summary
const items = [
  { balance: 100, ageing: computeAgeing([{ id: 1, amount: 100, created_at: daysAgo(5) }], now) },
  { balance: 200, ageing: computeAgeing([{ id: 2, amount: 200, created_at: daysAgo(45) }], now) },
  { balance: 300, ageing: computeAgeing([{ id: 3, amount: 300, created_at: daysAgo(200) }], now) },
  { balance: 50, ageing: computeAgeing([], now) }, // owes per the customer row but no ledger -> undated
  { balance: 0, ageing: null },
];
const s = summariseBuckets(items);
eq("summary 0-30", s.b0_30, { customers: 1, amount: 100 });
eq("summary 31-60", s.b31_60, { customers: 1, amount: 200 });
eq("summary 61-90", s.b61_90, { customers: 0, amount: 0 });
eq("summary 90+", s.b90_plus, { customers: 1, amount: 300 });
eq("summary undated", s.undated, { customers: 1, amount: 50 });

eq("defaulter score undated", defaulterScore(500, null), 0);
eq("large old beats small old", defaulterScore(1000, 100) > defaulterScore(100, 100), true);
eq("old beats fresh at same amount", defaulterScore(500, 120) > defaulterScore(500, 5), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
