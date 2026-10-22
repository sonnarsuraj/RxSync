/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/profit-loss.ts, month-utils.ts and margins.ts.   Run: node scripts/test-profit-loss.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const pl = load("src/lib/profit-loss.ts");
const mu = load("src/lib/month-utils.ts");
const mg = load("src/lib/margins.ts");

// --- month helpers
eq("IST month: 1am IST on 1 Nov is November", mu.monthKeyIST("2026-10-31T19:30:00Z"), "2026-11");
eq("IST month: 11pm IST on 31 Oct is October", mu.monthKeyIST("2026-10-31T18:00:00Z"), "2026-10");
eq("addMonths across year", mu.addMonths("2026-01", -1), "2025-12");
eq("addMonths forward", mu.addMonths("2026-11", 2), "2027-01");
eq("range start", mu.monthRangeIST("2026-10").start.toISOString(), "2026-09-30T18:30:00.000Z");
eq("range end", mu.monthRangeIST("2026-10").end.toISOString(), "2026-10-31T18:30:00.000Z");
eq("lastMonths", mu.lastMonths(3, "2026-02"), ["2025-12", "2026-01", "2026-02"]);
eq("isMonthKey ok", mu.isMonthKey("2026-10"), true);
eq("isMonthKey bad", mu.isMonthKey("2026-13"), false);
eq("label", mu.monthLabel("2026-10"), "Oct 2026");
eq("pctChange up", mu.pctChange(150, 100), 50);
eq("pctChange down", mu.pctChange(50, 100), -50);
eq("pctChange no base", mu.pctChange(50, 0), null);
eq("csv quoting", mu.toCsv([["a,b", 'say "hi"', 3, null]]), '"a,b","say ""hi""",3,');

// --- sale line maths (post-cutover: price is GST-inclusive)
const cost = new Map([[1, 60]]);
const l1 = pl.saleLine({ batch_id: 1, quantity: 2, free_quantity: 1, unit_price: 112, discount_percent: 0, gst_percent: 12 }, "2026-10-10T10:00:00Z", cost);
eq("taxable = inclusive / 1.12", Math.round(l1.taxable * 100) / 100, 200);
eq("cost counts free units", l1.cost, 180);
eq("cost known", l1.costKnown, true);
const l2 = pl.saleLine({ batch_id: 9, quantity: 1, free_quantity: 0, unit_price: 100, discount_percent: 10, gst_percent: 0 }, "2026-10-10T10:00:00Z", cost);
eq("discount applied", l2.taxable, 90);
eq("unknown batch cost -> 0 and flagged", [l2.cost, l2.costKnown], [0, false]);

// --- return line
const r1 = pl.returnLine({ refund_amount: 112, quantity: 1, batch_id: 1, gst_percent: 12 }, cost);
eq("return taxable", Math.round(r1.taxable * 100) / 100, 100);
eq("return cost", r1.cost, 60);

// --- P&L
const pnl = pl.buildPnl({
  sales: [l1, l2],
  returns: [r1],
  expenses: [
    { category: "rent", amount: "30" },
    { category: "salary", amount: 50 },
    { category: "rent", amount: 10 },
  ],
  billCount: 2,
});
eq("gross sales", pnl.grossSales, 290);
eq("returns", pnl.returns, 100);
eq("net revenue", pnl.netRevenue, 190);
eq("cogs net of returned stock", pnl.cogs, 120);
eq("gross profit", pnl.grossProfit, 70);
eq("margin pct", pnl.marginPct, 36.8);
eq("expense order", pnl.expensesByCategory, [{ category: "salary", amount: 50 }, { category: "rent", amount: 40 }]);
eq("net profit", pnl.netProfit, -20);
eq("unknown cost lines", pnl.unknownCostLines, 1);
const empty = pl.buildPnl({ sales: [], returns: [], expenses: [] });
eq("empty month: no margin", empty.marginPct, null);
eq("empty month: zero", [empty.netRevenue, empty.netProfit], [0, 0]);

// --- margins
const rows = mg.groupMargins([
  { group: "Tablet", taxable: 1000, cost: 700, costKnown: true },
  { group: "Tablet", taxable: 500, cost: 0, costKnown: false },
  { group: "Syrup", taxable: 200, cost: 190, costKnown: true },
  { group: "Mystery", taxable: 50, cost: 0, costKnown: false },
]);
eq("sorted by revenue", rows.map((r) => r.group), ["Tablet", "Syrup", "Mystery"]);
eq("margin ignores uncosted revenue", rows[0].marginPct, 30);
eq("unknown share", rows[0].unknownShare, 0.333);
eq("low margin flagged", rows[1].low, true);
eq("5% margin", rows[1].marginPct, 5);
eq("no cost anywhere -> null, not flagged", [rows[2].marginPct, rows[2].low], [null, false]);
eq("exactly 10% is not low", mg.groupMargins([{ group: "x", taxable: 100, cost: 90, costKnown: true }])[0].low, false);
const tm = mg.totalMargin(rows);
eq("total revenue", tm.revenue, 1750);
eq("total margin", tm.marginPct, 25.8);
eq("billFactor with a 100 invoice discount", Math.round(pl.billFactor({ total: 1020, discount_amount: 100 }) * 1e6) / 1e6, Math.round((1020 / 1120) * 1e6) / 1e6);
eq("billFactor without discount", pl.billFactor({ total: 500, discount_amount: 0 }), 1);
done();

