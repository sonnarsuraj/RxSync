/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/cash-book.ts.   npm run test:cash-book
const { load, makeEq } = require("./_accounts-load.cjs");
const c = load("src/lib/cash-book.ts");
const { eq, done } = makeEq();

// --- days (IST)
eq("isDayKey ok", c.isDayKey("2026-10-22"), true);
eq("isDayKey bad format", c.isDayKey("22-10-2026"), false);
eq("isDayKey impossible date", c.isDayKey("2026-02-30"), false);
eq("isDayKey non-string", c.isDayKey(20261022), false);
eq("todayIST at 20:00 UTC is next IST day", c.todayIST(new Date("2026-10-22T20:00:00Z")), "2026-10-23");
eq("todayIST at 10:00 UTC same day", c.todayIST(new Date("2026-10-22T10:00:00Z")), "2026-10-22");
eq("shiftDay month boundary", c.shiftDay("2026-03-01", -1), "2026-02-28");
eq("shiftDay leap", c.shiftDay("2028-02-28", 1), "2028-02-29");
eq("dayBoundsIST", c.dayBoundsIST("2026-10-22"), { start: "2026-10-21T18:30:00.000Z", end: "2026-10-22T18:30:00.000Z" });

// --- figures
const sales = [
  { total: 500, amount_paid: 500, payment_mode: "cash" },
  { total: 300, amount_paid: 300, payment_mode: "upi", cash_portion: 100 }, // 100 cash + 200 upi
  { total: 200, amount_paid: 50, payment_mode: "credit" }, // 50 up front in cash, 150 udhaar
  { total: 400, amount_paid: 400, payment_mode: "card" },
];
const f = c.dayFigures({
  sales,
  returns: [
    { total_refund: 40, sales: { customer_id: null, status: "completed" } }, // walk-in refund counts
    { total_refund: 70, sales: { customer_id: 5, status: "completed" } }, // goes to udhaar
    { total_refund: 25, sales: { customer_id: null, status: "cancelled" } },
    { total_refund: 10, sales: null },
  ],
  expenses: [
    { amount: 60, payment_mode: "cash" },
    { amount: 999, payment_mode: "upi" },
  ],
  udhaarPayments: [{ amount: -300 }, { amount: "-50.50" }],
});
eq("cash sales: 500 + 100 + 50", f.cashSales, 650);
eq("cash refunds only walk-in not cancelled", f.cashRefunds, 40);
eq("cash expenses only cash", f.cashExpenses, 60);
eq("reversed payment nets out", c.dayFigures({ sales: [], returns: [], expenses: [], udhaarPayments: [{ amount: -500 }, { amount: 500 }] }).udhaarCollected, 0);
eq("udhaar magnitude", f.udhaarCollected, 350.5);
eq("expected without udhaar", c.expectedCash(f, 1000, false), 1550); // 1000+650-40-60
eq("expected with udhaar", c.expectedCash(f, 1000, true), 1900.5);
eq("negative float clamped", c.expectedCash(f, -5, false), 550);
eq("garbage float -> 0", c.expectedCash(f, NaN, false), 550);
eq("empty day", c.dayFigures({ sales: [], returns: [], expenses: [], udhaarPayments: [] }), { cashSales: 0, cashRefunds: 0, cashExpenses: 0, udhaarCollected: 0 });
eq("overpaid bill capped", c.dayFigures({ sales: [{ total: 100, amount_paid: 150, payment_mode: "cash" }], returns: [], expenses: [], udhaarPayments: [] }).cashSales, 100);

// --- variance
eq("variance short", c.varianceOf(1540, 1550), -10);
eq("variance float noise", c.varianceOf(0.3, 0.1 + 0.2), 0);
eq("status match", c.varianceStatus(0), "match");
eq("status short", c.varianceStatus(-0.5), "short");
eq("status over", c.varianceStatus(12), "over");
eq("status tiny noise = match", c.varianceStatus(0.001), "match");

// --- denominations
const n = c.normalizeDenominations({ 500: 2, 200: "3", 100: -4, 50: 1.9, 20: "x", coins: "12.345", extra: 9 });
eq("normalize notes", n.counts, { 500: 2, 200: 3, 50: 1 });
eq("normalize coins", n.coins, 12.35);
eq("normalize garbage", c.normalizeDenominations(null), { counts: {}, coins: 0 });
eq("normalize caps huge", c.normalizeDenominations({ 500: 9e12 }).counts[500], 1000000);
eq("toStored drops zeros", c.toStoredDenominations({ 500: 1, 200: 0 }, 0), { 500: 1 });
eq("toStored coins", c.toStoredDenominations({ 10: 3 }, 5.5), { 10: 3, coins: 5.5 });
eq("countedFromStored", c.countedFromStored({ 500: 2, 200: 3, 100: 1, 50: 1, 20: 2, 10: 3, coins: 15 }), 1000 + 600 + 100 + 50 + 40 + 30 + 15);
eq("countedFromStored empty", c.countedFromStored({}), 0);
eq("DENOMINATIONS re-exported", [...c.DENOMINATIONS], [500, 200, 100, 50, 20, 10]);

// --- opening float suggestion
const saved = [
  { day: "2026-10-20", counted_cash: "1200.50" },
  { day: "2026-10-18", counted_cash: 900 },
  { day: "2026-10-23", counted_cash: 5000 },
];
eq("opening = latest earlier day", c.suggestedOpeningFloat(saved, "2026-10-22"), 1200.5);
eq("opening ignores same day and later", c.suggestedOpeningFloat(saved, "2026-10-20"), 900);
eq("opening none", c.suggestedOpeningFloat(saved, "2026-10-01"), 0);
eq("opening empty list", c.suggestedOpeningFloat([], "2026-10-01"), 0);

// --- history
const hist = [
  { day: "2026-10-22", opening_float: 500, expected_cash: 1500, counted_cash: 1490, variance: -10, locked_at: "2026-10-22T20:00:00Z" },
  { day: "2026-10-21", opening_float: 500, expected_cash: 1000, counted_cash: 1000, variance: 0, locked_at: null },
  { day: "2026-10-20", opening_float: 0, expected_cash: 800, counted_cash: 830, variance: 30, locked_at: null },
];
eq("history totals", c.historyTotals(hist), { days: 3, short: 1, over: 1, matched: 1, netVariance: 20 });
eq("history csv", c.historyCsvRows(hist)[0], ["2026-10-22", "500.00", "1500.00", "1490.00", "-10.00", "locked"]);
eq("history csv open", c.historyCsvRows(hist)[1][5], "open");
eq("history totals empty", c.historyTotals([]), { days: 0, short: 0, over: 0, matched: 0, netVariance: 0 });

done();
