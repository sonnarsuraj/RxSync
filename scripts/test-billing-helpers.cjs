/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of the billing counter helpers (src/app/dashboard/billing/components/billing-helpers.ts).
// Run from the project root:   npm run test:billing-helpers
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));

const src = fs.readFileSync(path.join(root, "src/app/dashboard/billing/components/billing-helpers.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { daysUntil, expiryState, tenderSuggestions, packBreakdown, topDoctors, creditStatus } = mod.exports;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

eq("daysUntil: same day", daysUntil("2026-10-21", "2026-10-21"), 0);
eq("daysUntil: 22 days ahead", daysUntil("2026-11-12", "2026-10-21"), 22);
eq("daysUntil: across a month and year end", daysUntil("2027-01-05", "2026-12-25"), 11);
eq("daysUntil: yesterday is -1", daysUntil("2026-10-20", "2026-10-21"), -1);
eq("daysUntil: leap day counted", daysUntil("2028-03-01", "2028-02-28"), 2);
eq("daysUntil: garbage is never 'soon'", daysUntil("nope", "2026-10-21"), Number.POSITIVE_INFINITY);

eq("expiryState expired", expiryState(-1), "expired");
eq("expiryState today is urgent", expiryState(0), "urgent");
eq("expiryState 30 is urgent", expiryState(30), "urgent");
eq("expiryState 31 is soon", expiryState(31), "soon");
eq("expiryState 60 is soon", expiryState(60), "soon");
eq("expiryState 61 is ok", expiryState(61), "ok");

eq("tender for 542", tenderSuggestions(542), [550, 600, 1000]);
eq("tender for 542.7", tenderSuggestions(542.7), [550, 600, 1000]);
eq("tender for 100 (exact multiple)", tenderSuggestions(100), [500, 1000]);
eq("tender for 40", tenderSuggestions(40), [50, 100, 500]);
eq("tender for 1500", tenderSuggestions(1500), [2000]);
eq("tender for 0 / negative", [tenderSuggestions(0), tenderSuggestions(-5)], [[], []]);

eq("breakdown: strip + loose", packBreakdown(14, 10, "tablet", "strip"), "1 strip + 4 tablets");
eq("breakdown: whole strips", packBreakdown(30, 10, "tablet", "strip"), "3 strips");
eq("breakdown: less than a strip", packBreakdown(6, 10, "tablet", "strip"), "6 tablets");
eq("breakdown: single unit", packBreakdown(1, 10, "tablet", "strip"), "1 tablet");
eq("breakdown: no pack size", packBreakdown(3, 0, "bottle", "box"), "3 bottles");

const docs = topDoctors([
  { doctor_name: "Dr. S. P. Patil", doctor_reg_no: "MMC-42190" },
  { doctor_name: "Dr. V. R. Kulkarni", doctor_reg_no: null },
  { doctor_name: "dr. v. r.  kulkarni", doctor_reg_no: "MMC-84920" },
  { doctor_name: "  ", doctor_reg_no: "X" },
  { doctor_name: null, doctor_reg_no: null },
  { doctor_name: "Dr. Joshi", doctor_reg_no: "" },
]);
eq("topDoctors: most frequent first, names merged ignoring case/spacing", docs.map((d) => d.name), ["Dr. V. R. Kulkarni", "Dr. S. P. Patil", "Dr. Joshi"]);
eq("topDoctors: keeps a registration number from any row", docs[0].regNo, "MMC-84920");
eq("topDoctors: blanks ignored", docs.length, 3);
eq("topDoctors: limit", topDoctors(Array.from({ length: 9 }, (_, i) => ({ doctor_name: `Dr ${i}`, doctor_reg_no: null })), 4).length, 4);
eq("topDoctors: tie goes to the most recent (first row)", topDoctors([{ doctor_name: "B", doctor_reg_no: null }, { doctor_name: "A", doctor_reg_no: null }]).map((d) => d.name), ["B", "A"]);

eq("credit within limit", creditStatus(1420, 5000, 542), { after: 1962, hasLimit: true, overLimit: false });
eq("credit over limit", creditStatus(4800, 5000, 542), { after: 5342, hasLimit: true, overLimit: true });
eq("credit exactly at limit is allowed", creditStatus(4458, 5000, 542).overLimit, false);
eq("no limit set", creditStatus(100000, null, 500).overLimit, false);
eq("limit 0 means none", creditStatus(10, 0, 500).hasLimit, false);
eq("advance (negative balance) offsets the bill", creditStatus(-200, 1000, 500).after, 300);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
