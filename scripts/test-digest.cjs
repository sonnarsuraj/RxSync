/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/digest.ts + src/lib/anomalies.ts.  Run: node scripts/test-digest.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const d = load("src/lib/digest.ts");
const a = load("src/lib/anomalies.ts");
const { eq, done } = makeEq();

// ---- top medicines
eq("top aggregates by name", d.topMedicinesByQuantity([{ name: "A", quantity: 2 }, { name: "B", quantity: 5 }, { name: "A", quantity: 4 }]), [{ name: "A", quantity: 6 }, { name: "B", quantity: 5 }]);
eq("top ignores bad rows", d.topMedicinesByQuantity([{ name: "", quantity: 3 }, { name: "X", quantity: 0 }, { name: "Y", quantity: "abc" }, { name: "Z", quantity: "2" }]), [{ name: "Z", quantity: 2 }]);
eq("top limit 5 and name tie-break", d.topMedicinesByQuantity("abcdefg".split("").map((n) => ({ name: n, quantity: 1 }))).map((m) => m.name), ["a", "b", "c", "d", "e"]);

eq("same weekday last week", d.sameWeekdayLastWeek("2026-10-22"), "2026-10-15");
eq("same weekday across month", d.sameWeekdayLastWeek("2026-10-03"), "2026-09-26");

// ---- digest
const sale = (total, paid, mode, cashPortion) => ({ total, amount_paid: paid, payment_mode: mode, cash_portion: cashPortion });
const dig = d.buildDigest({
  date: "2026-10-22",
  todaySales: [sale(1000, 1000, "cash"), sale(500, 500, "upi"), sale(300, 100, "cash"), sale(200, 200, "card")],
  lastWeekSales: [sale(1000, 1000, "cash"), sale(1000, 1000, "upi")],
  udhaarCollected: -250,
  topItems: [{ name: "Dolo", quantity: 3 }],
  lowStockCount: 4,
  expiring30Count: 2,
  anomalies: [],
});
eq("today total", dig.today.totalSales, 2000);
eq("today bills", dig.today.billCount, 4);
eq("today avg", dig.today.averageBill, 500);
eq("today split", [dig.today.cash, dig.today.upi, dig.today.card, dig.today.onCredit], [1100, 500, 200, 200]);
eq("delta sales vs last week", dig.deltas.sales, 0);
eq("delta bills", dig.deltas.bills, 100);
eq("delta avg", dig.deltas.averageBill, -50);
eq("udhaar collected is positive", dig.udhaarCollected, 250);
const empty = d.buildDigest({ date: "x", todaySales: [], lastWeekSales: [], udhaarCollected: 0, topItems: [], lowStockCount: 0, expiring30Count: 0, anomalies: [] });
eq("empty day has null deltas", empty.deltas, { sales: null, bills: null, averageBill: null });
eq("delta format", [d.formatDelta(12.5), d.formatDelta(-3), d.formatDelta(0), d.formatDelta(null)], ["+12.5%", "-3%", "0%", ""]);

const labels = {
  title: "Today at a glance", sales: "Sales", bills: "Bills", avgBill: "Average bill", cash: "Cash", upi: "UPI", card: "Card", udhaar: "Udhaar",
  udhaarCollected: "Udhaar collected", vsLastWeek: "vs last week", topMedicines: "Top medicines", lowStock: "Low stock", expiring: "Expiring in 30 days",
  needsReview: "Needs review", anomaly: (x) => `${x.kind} ${x.saleNumber ?? ""}`.trim(),
};
const money = (n) => `Rs ${n}`;
const text = d.formatDigestText({ ...dig, anomalies: [{ kind: "cancelled", saleNumber: "INV-9", value: 10 }] }, "Test Pharmacy", labels, money, "22 Oct 2026");
eq("text has header", text.split("\n")[0], "*Test Pharmacy* - Today at a glance (22 Oct 2026)");
eq("text has sales + delta", text.includes("Sales: Rs 2000 (0% vs last week)"), true);
eq("text has top medicine", text.includes("1. Dolo x 3"), true);
eq("text has anomaly", text.includes("- cancelled INV-9"), true);
eq("text without anomalies has no review block", d.formatDigestText(dig, "S", labels, money).includes("Needs review"), false);
eq("whatsapp url has no number", d.digestWhatsAppUrl("hi there\n*x*"), "https://wa.me/?text=hi%20there%0A*x*");

// ---- anomalies
const bill = (o) => ({ id: 1, sale_number: "INV-1", status: "completed", subtotal: 1000, cgst_amount: 0, sgst_amount: 0, discount_amount: 0, total: 1000, edit_count: 0, ...o });
eq("discount percent (total is after the discount: 750 paid + 250 off = 1000 before)", a.discountPercent(bill({ total: 750, discount_amount: 250 })), 25);
eq("discount percent: 40% off an Rs 85 item (Rs 51 paid, Rs 34 off)", a.discountPercent(bill({ total: 51, discount_amount: 34 })), 40);
eq("discount percent of empty bill", a.discountPercent(bill({ total: 0, discount_amount: 0 })), 0);
eq("no discount, no percent", a.discountPercent(bill({ total: 100, discount_amount: 0 })), 0);
eq("line-level discount over 25% is flagged without rupees", a.detectAnomalies({ bills: [bill({ total: 51, max_line_discount_pct: 40 })] }).map((x) => [x.kind, x.value, x.amount]), [["high_discount", 40, undefined]]);
eq("line-level discount of 20% is not flagged", a.detectAnomalies({ bills: [bill({ max_line_discount_pct: 20 })] }), []);
eq("bill-level wins when it is the bigger one", a.detectAnomalies({ bills: [bill({ total: 51, discount_amount: 34, max_line_discount_pct: 30 })] }).map((x) => [x.value, x.amount]), [[40, 34]]);
eq("exactly 25% is not flagged", a.detectAnomalies({ bills: [bill({ discount_amount: 250 })] }), []);
eq("26% is flagged", a.detectAnomalies({ bills: [bill({ discount_amount: 260, total: 740 })] }).map((x) => [x.kind, x.value, x.amount]), [["high_discount", 26, 260]]);
eq("custom threshold", a.detectAnomalies({ bills: [bill({ discount_amount: 100 })], discountThresholdPct: 5 }).length, 1);
eq("cancelled flagged once, not as discount", a.detectAnomalies({ bills: [bill({ status: "cancelled", discount_amount: 900 })] }).map((x) => x.kind), ["cancelled"]);
eq("edited flagged", a.detectAnomalies({ bills: [bill({ edit_count: 2 })] }).map((x) => x.kind), ["edited"]);
eq("edited + discount both flagged", a.detectAnomalies({ bills: [bill({ edit_count: 1, discount_amount: 500 })] }).map((x) => x.kind), ["high_discount", "edited"]);
eq("clean bill", a.detectAnomalies({ bills: [bill({})] }), []);
eq("cash variance short", a.detectAnomalies({ bills: [], cashVariance: { date: "d", expected: 5000, counted: 4800 } }), [{ kind: "cash_variance", value: -200 }]);
eq("cash variance within tolerance", a.detectAnomalies({ bills: [], cashVariance: { date: "d", expected: 5000, counted: 5000.5 } }), []);
eq("cash variance first, then discount, cancelled, edited",
  a.detectAnomalies({
    bills: [bill({ id: 1, edit_count: 1 }), bill({ id: 2, status: "cancelled" }), bill({ id: 3, discount_amount: 400 })],
    cashVariance: { date: "d", expected: 100, counted: 50 },
  }).map((x) => x.kind), ["cash_variance", "high_discount", "cancelled", "edited"]);
done();
