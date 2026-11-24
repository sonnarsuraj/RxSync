/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/chat-answers.ts (periods, spelling tolerance, formatting, follow-ups).   Run: node scripts/test-chat-answers.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const a = load("src/lib/chat-answers.ts");
const iso = (d) => d.toISOString();

// ---- periods (IST days; the server clock is UTC) ----
// Wed 26 Nov 2026, 10:00 IST = 04:30 UTC
const wed = new Date("2026-11-26T04:30:00Z");
let r = a.salesPeriodRange("yesterday", wed);
eq("yesterday from = 25 Nov 00:00 IST", iso(r.from), "2026-11-24T18:30:00.000Z");
eq("yesterday to = 26 Nov 00:00 IST", iso(r.to), "2026-11-25T18:30:00.000Z");
eq("day before yesterday", [iso(r.prevFrom), iso(r.prevTo)], ["2026-11-23T18:30:00.000Z", "2026-11-24T18:30:00.000Z"]);
r = a.salesPeriodRange("week", wed);
eq("week starts Monday 23 Nov IST", iso(r.from), "2026-11-22T18:30:00.000Z");
eq("week runs to now", iso(r.to), iso(wed));
eq("last week from Monday 16 Nov", iso(r.prevFrom), "2026-11-15T18:30:00.000Z");
eq("last week to same time a week ago", iso(r.prevTo), "2026-11-19T04:30:00.000Z");
// Monday 00:10 IST (Sunday 18:40 UTC): the week is the Monday that just began, not the UTC Sunday
const mondayEarly = new Date("2026-11-22T18:40:00Z");
eq("just after midnight Monday IST", iso(a.salesPeriodRange("week", mondayEarly).from), "2026-11-22T18:30:00.000Z");
// Sunday 29 Nov 23:00 IST
eq("Sunday belongs to the week that started Monday", iso(a.salesPeriodRange("week", new Date("2026-11-29T17:30:00Z")).from), "2026-11-22T18:30:00.000Z");
r = a.salesPeriodRange("month", wed);
eq("month starts 1 Nov IST", iso(r.from), "2026-10-31T18:30:00.000Z");
eq("last month starts 1 Oct IST", iso(r.prevFrom), "2026-09-30T18:30:00.000Z");
eq("last month to same point (26 Oct 10:00 IST)", iso(r.prevTo), "2026-10-26T04:30:00.000Z");
// 31 March 20:00 IST: February is shorter, so last month's window stops at 1 March 00:00 IST
r = a.salesPeriodRange("month", new Date("2027-03-31T14:30:00Z"));
eq("March 31 vs February clamps at Feb end", iso(r.prevTo), "2027-02-28T18:30:00.000Z");
eq("January compares with December", iso(a.salesPeriodRange("month", new Date("2027-01-10T04:30:00Z")).prevFrom), "2026-11-30T18:30:00.000Z");
r = a.salesPeriodRange("last7", wed);
eq("last 7 days = 20 Nov 00:00 IST to now", [iso(r.from), iso(r.to)], ["2026-11-19T18:30:00.000Z", iso(wed)]);
eq("same days a week earlier", [iso(r.prevFrom), iso(r.prevTo)], ["2026-11-12T18:30:00.000Z", "2026-11-19T04:30:00.000Z"]);

// ---- spelling ----
const meds = [{ name: "Dolo 650 Tablet" }, { name: "Dolonex DT" }, { name: "Crocin Advance" }, { name: "Paracetamol 500" }, { name: "Pan 40" }];
eq("dollo -> Dolo first", a.closestMatches("dollo", meds)[0].name, "Dolo 650 Tablet");
eq("crocine -> Crocin", a.closestMatches("crocine", meds).map((m) => m.name), ["Crocin Advance"]);
eq("paracitamol -> Paracetamol", a.closestMatches("paracitamol", meds)[0].name, "Paracetamol 500");
eq("nonsense matches nothing", a.closestMatches("xyzzy", meds), []);
eq("unrelated short word matches nothing", a.closestMatches("bad", [{ name: "Bandage Roll" }]), []);
eq("identical words score 1", a.wordSimilarity("dolo", "dolo"), 1);

// ---- formatting ----
eq("cell strips markdown breakers", a.cell("A|B *C* [x]"), "A B C x");
eq("cell of empty is a dash", a.cell(""), "-");
eq("date column shows India date", a.displayDate("2026-11-24"), "24 Nov 2026");
eq("timestamp shows India date (UTC evening = next IST day)", a.displayDate("2026-11-24T20:00:00Z"), "25 Nov 2026");
eq("percent change", a.percentChange(120, 100), 20);
eq("no change % without a base", a.percentChange(50, 0), null);
const ps = a.formatPeriodSales({ period: "week", count: 4, total: 1000, prevCount: 5, prevTotal: 1250 }, { label: "This week", prevLabel: "last week to this time" });
eq("period sales headline", ps.startsWith("**This week: ₹1,000"), true);
eq("period sales down 20%", ps.includes("▼ Down **20%**"), true);
eq("payment split table", a.formatPaymentSplit({ count: 2, cash: 100, upi: 50, card: 0, credit: 25 }).includes("| Udhaar (not paid) | ₹25.00 |"), true);
eq("no bills today", a.formatPaymentSplit({ count: 0, cash: 0, upi: 0, card: 0, credit: 0 }), "No completed bills yet today.");
const batches = a.formatMedicineBatches({ today: "2026-11-24", fuzzy: false, medicines: [{ id: 1, name: "Dolo 650", unitLabel: "strip", batches: [{ batchNo: "B1", expiryDate: "2026-11-23", quantity: 2, mrp: 30 }, { batchNo: "B2", expiryDate: "2027-05-31", quantity: 10, mrp: 32.5 }] }] }, "dolo");
eq("batches total", batches.includes("12 strip in stock"), true);
eq("expired batch flagged", batches.includes("23 Nov 2026 ⚠️ expired"), true);
eq("batch expiring today is not expired", a.formatMedicineBatches({ today: "2026-11-24", fuzzy: false, medicines: [{ id: 1, name: "X", unitLabel: "u", batches: [{ batchNo: "B", expiryDate: "2026-11-24", quantity: 1, mrp: null }] }] }, "x").includes("expired"), false);
eq("no medicine", a.formatMedicineBatches({ today: "2026-11-24", fuzzy: false, medicines: [] }, "zz").startsWith("No medicine matching"), true);
const many = a.formatCustomerBills({ fuzzy: false, customers: [{ id: 1, name: "Rahul A", phone: null }, { id: 2, name: "Rahul B", phone: "98" }], bills: [] }, "rahul");
eq("several customers asks which", many.includes("Which one?") && many.includes("[Rahul B](/dashboard/customers/2)"), true);
const one = a.formatCustomerBills({ fuzzy: false, customers: [{ id: 7, name: "Rahul", phone: null }], bills: [{ id: 9, number: "INV-20261124-0001", date: "2026-11-24T05:00:00Z", total: 120, mode: "cash", status: "completed" }] }, "rahul");
eq("bill row links the invoice", one.includes("[INV-20261124-0001](/dashboard/sales/9/invoice)"), true);
eq("cancelled bill is marked", a.formatCustomerBills({ fuzzy: false, customers: [{ id: 7, name: "R", phone: null }], bills: [{ id: 9, number: "N", date: "2026-11-24", total: 1, mode: "cash", status: "cancelled" }] }, "r").includes("(cancelled)"), true);

// ---- follow-ups ----
const labels = (f) => f.map((x) => x.label);
eq("start buttons", labels(a.followUpsFor("help")), ["Today's sales", "Low stock", "Expiring soon", "Who owes"]);
eq("period buttons skip the current one", labels(a.followUpsFor("salesPeriod", undefined, "week")), ["Today", "Yesterday", "This month", "Reports"]);
eq("one medicine -> batches + inventory", a.followUpsFor("medicineStock", { medicines: [{ id: 3, name: "Dolo 650" }] }), [
  { label: "Batches & expiry", say: "batches of Dolo 650" },
  { label: "Open in inventory", href: "/dashboard/inventory?q=Dolo%20650" },
]);
eq("one customer -> bills + open", a.followUpsFor("customerBalance", { customers: [{ id: 5, name: "Rahul" }] }), [
  { label: "Recent bills", say: "bills of Rahul" },
  { label: "Open customer", href: "/dashboard/customers/5" },
]);
eq("invoice -> open it", a.followUpsFor("invoice", { sale: { id: 42 } })[0], { label: "Open invoice", href: "/dashboard/sales/42/invoice" });
eq("invoice without id has no open button", labels(a.followUpsFor("invoice", {})), ["How to return"]);
done();
