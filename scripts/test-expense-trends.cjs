/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/expense-trends.ts.   Run: node scripts/test-expense-trends.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const et = load("src/lib/expense-trends.ts");

const exp = [
  { category: "rent", amount: "1000", expense_date: "2026-10-05T05:00:00Z" },
  { category: "rent", amount: 1000, expense_date: "2026-09-05T05:00:00Z" },
  { category: "salary", amount: 3000, expense_date: "2026-10-10T05:00:00Z" },
  { category: "salary", amount: 1500, expense_date: "2026-09-10T05:00:00Z" },
  { category: "tea", amount: 40, expense_date: "2026-10-31T19:00:00Z" }, // 00:30 IST on 1 Nov -> November, outside the window
  { category: "old", amount: 99999, expense_date: "2026-01-01T05:00:00Z" }, // before the window
];
const t = et.buildExpenseTrend(exp, 3, "2026-10");
eq("months", t.months, ["2026-08", "2026-09", "2026-10"]);
eq("category order by spend", t.categories, ["salary", "rent"]);
eq("month totals", t.monthTotals, [0, 2500, 4000]);
eq("grand total", t.total, 6500);
eq("cell", t.cells[2].salary, 3000);
eq("MoM change", t.momChangePct, 60);
const salary = t.categoryTotals.find((c) => c.category === "salary");
eq("salary share", salary.sharePct, 69.2);
eq("salary change", salary.changePct, 100);
eq("rent flat", t.categoryTotals.find((c) => c.category === "rent").changePct, 0);
const e = et.buildExpenseTrend([], 6, "2026-10");
eq("empty: no categories", e.categories, []);
eq("empty: no mom", e.momChangePct, null);
eq("window start key", et.windowStartKey(12, "2026-10"), "2025-11");
done();
