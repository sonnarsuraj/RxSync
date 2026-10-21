/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/dashboard-desktop.ts (the desktop dashboard's chart maths).
// Run from the project root:   npm run test:dashboard-desktop
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));

const src = fs.readFileSync(path.join(root, "src/lib/dashboard-desktop.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { buildDailySeries, buildHourlyRush, hourLabel, paymentMix, sparklinePoints, istHourOf, summarizeRxRegister, formatCompactInr } = mod.exports;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// IST midnight of 2026-10-21 is 2026-10-20T18:30:00Z.
const today = new Date("2026-10-20T18:30:00Z");
const series = buildDailySeries(
  [
    { sale_date: "2026-10-21T10:00:00Z", total: "100.50" }, // 3:30 pm IST today
    { sale_date: "2026-10-20T19:00:00Z", total: 50 }, // 12:30 am IST on the 21st: still today
    { sale_date: "2026-10-20T18:00:00Z", total: 70 }, // 11:30 pm IST on the 20th: yesterday
    { sale_date: "2026-07-01T00:00:00Z", total: 999 }, // far outside the window
  ],
  3,
  today,
);
eq("series length and order", series.map((p) => p.date), ["2026-10-19", "2026-10-20", "2026-10-21"]);
eq("evening bill stays on its IST day", series.map((p) => p.total), [0, 70, 150.5]);
eq("bill counts", series.map((p) => p.count), [0, 1, 2]);
eq("label", series[2].label, "Oct 21");
eq("90-day series is 90 long", buildDailySeries([], 90, today).length, 90);

eq("IST hour rolls past midnight UTC", istHourOf("2026-10-20T19:00:00Z"), 0);
eq("hour label noon", hourLabel(12), "12 PM");
eq("hour label midnight", hourLabel(0), "12 AM");
eq("hour label 9", hourLabel(9), "9 AM");

// 4 bills at 7 pm IST (13:30Z), 1 bill at 11 am IST (05:30Z), 1 at 11:30 pm IST (18:00Z) -> window widens to 23.
const rush = buildHourlyRush([
  ...Array.from({ length: 4 }, () => ({ sale_date: "2026-10-21T13:30:00Z" })),
  { sale_date: "2026-10-21T05:30:00Z" },
  { sale_date: "2026-10-21T18:00:00Z" },
]);
eq("rush window widens for late bills", [rush[0].hour, rush[rush.length - 1].hour], [9, 23]);
eq("busiest hour is peak", rush.find((b) => b.hour === 19), { hour: 19, count: 4, peak: true });
eq("quiet hour is not peak", rush.find((b) => b.hour === 11).peak, false);
eq("empty hour has no peak", rush.find((b) => b.hour === 15), { hour: 15, count: 0, peak: false });
eq("no bills means no peaks", buildHourlyRush([]).some((b) => b.peak), false);

const mix = paymentMix([
  { key: "cash", amount: 50 },
  { key: "upi", amount: 30 },
  { key: "card", amount: 0 },
  { key: "credit", amount: 20 },
]);
eq("mix total", mix.total, 100);
eq("mix drops zero slices", mix.slices.map((s) => s.key), ["cash", "upi", "credit"]);
eq("mix percentages", mix.slices.map((s) => s.pct), [50, 30, 20]);
eq("empty mix", paymentMix([{ key: "cash", amount: 0 }]), { total: 0, slices: [] });

eq("sparkline flat series sits mid-height", sparklinePoints([5, 5, 5], 80, 30), "0,15 40,15 80,15");
eq("sparkline rises toward the top", sparklinePoints([0, 10], 80, 30, 3), "0,27 80,3");
eq("sparkline empty", sparklinePoints([], 80, 30), "");

const rx = summarizeRxRegister([
  { id: 1, sale_number: "A", sale_date: "x", doctor_name: "Dr A", doctor_reg_no: "MH123" },
  { id: 2, sale_number: "B", sale_date: "x", doctor_name: "Dr B", doctor_reg_no: "  " },
  { id: 3, sale_number: "C", sale_date: "x", doctor_name: null, doctor_reg_no: null },
]);
eq("rx totals", [rx.total, rx.complete, rx.pct], [3, 1, 33]);
eq("rx missing flags", rx.missing.map((b) => [b.id, b.noDoctor, b.noRegNo]), [[2, false, true], [3, true, true]]);
eq("rx none", summarizeRxRegister([]).pct, null);

eq("compact rupees", [850, 27438, 120000, 35000000, 0].map(formatCompactInr), ["₹850", "₹27.4k", "₹1.2L", "₹3.5Cr", "₹0"]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
