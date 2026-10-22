/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/gst-summary.ts.   npm run test:gst-summary
const { load, makeEq } = require("./_accounts-load.cjs");
const g = load("src/lib/gst-summary.ts");
const { eq, done } = makeEq();

// Bill 1: 1 line 5% (incl 105 -> taxable 100, tax 5) + 1 line 12% (incl 112 -> 100, 12). No bill discount.
const sale1 = { id: 1, sale_number: "INV-1", sale_date: "2026-10-10T20:00:00Z", subtotal: 200, cgst_amount: 8.5, sgst_amount: 8.5, igst_amount: 0, round_off: 0, total: 217, payment_mode: "cash", customers: { name: "Ram", gst_number: "27 abcde1234f1z5" } };
const lines1 = [
  { sale_id: 1, quantity: 1, unit_price: 105, discount_percent: 0, gst_percent: 5 },
  { sale_id: 1, quantity: 1, unit_price: 112, discount_percent: 0, gst_percent: 12 },
];
const sm = g.salesByRate([sale1], lines1);
eq("5% taxable", Math.round(sm.get(5).taxable * 100) / 100, 100);
eq("5% cgst", Math.round(sm.get(5).cgst * 100) / 100, 2.5);
eq("12% cgst", Math.round(sm.get(12).cgst * 100) / 100, 6);

// Bill 2: IGST bill with 10% bill discount: header already reflects the discount; allocation keeps header totals.
const sale2 = { id: 2, sale_number: "INV-2", sale_date: "2026-10-11T05:00:00Z", subtotal: 90, cgst_amount: 0, sgst_amount: 0, igst_amount: 10.8, round_off: 0.2, total: 101, payment_mode: "upi", cash_portion: 20 };
const lines2 = [{ sale_id: 2, quantity: 2, unit_price: 56, discount_percent: 0, gst_percent: 12 }, { sale_id: 2, quantity: 1, unit_price: 0, gst_percent: 12 }];
const sm2 = g.salesByRate([sale2], lines2);
eq("igst allocated", Math.round(sm2.get(12).igst * 100) / 100, 10.8);
eq("taxable kept at header", Math.round(sm2.get(12).taxable * 100) / 100, 90);

// Bill with no lines -> unallocated, totals still preserved
const orphan = g.salesByRate([{ id: 3, sale_number: "X", sale_date: "2026-10-12T00:00:00Z", subtotal: 50, cgst_amount: 1, sgst_amount: 1, total: 52, payment_mode: "cash" }], []);
eq("orphan bucket", orphan.get(g.UNALLOCATED), { taxable: 50, cgst: 1, sgst: 1, igst: 0 });

// All lines 0% but header tax present (bad data) -> falls back to taxable weights, nothing lost
const zeroRate = g.salesByRate([{ id: 4, sale_number: "Z", sale_date: "2026-10-12T00:00:00Z", subtotal: 100, cgst_amount: 1, sgst_amount: 1, total: 102, payment_mode: "cash" }], [{ sale_id: 4, quantity: 1, unit_price: 100, gst_percent: 0 }]);
eq("zero-rate keeps header tax", zeroRate.get(0), { taxable: 100, cgst: 1, sgst: 1, igst: 0 });

// Purchases
const p1 = { id: 10, invoice_number: "B-1", purchase_date: "2026-10-05", subtotal: 100, cgst_amount: 6, sgst_amount: 6, total: 112, is_gst_inclusive: true, suppliers: { name: "Sup", gst_no: "27AAAAA0000A1Z5" } };
const pl1 = [{ purchase_id: 10, quantity: 1, unit_cost: 112, gst_percent: 12 }];
const pm = g.purchasesByRate([p1], pl1);
eq("purchase 12% taxable", Math.round(pm.get(12).taxable * 100) / 100, 100);
eq("purchase 12% sgst", Math.round(pm.get(12).sgst * 100) / 100, 6);
// exclusive purchase with discount + scheme: 10 x 100 x 0.9 x 0.9 = 810 taxable, 18% -> 145.8 tax
const pm2 = g.purchasesByRate([{ id: 11, invoice_number: null, purchase_date: "2026-10-06", subtotal: 810, cgst_amount: 72.9, sgst_amount: 72.9, total: 955.8, is_gst_inclusive: false }], [{ purchase_id: 11, quantity: 10, unit_cost: 100, discount_percent: 10, scheme_percent: 10, gst_percent: 18 }]);
eq("exclusive purchase 18% taxable", Math.round(pm2.get(18).taxable * 100) / 100, 810);

// Summary
const s = g.buildSummary(g.salesByRate([sale1, sale2], [...lines1, ...lines2]), g.purchasesByRate([p1], pl1));
eq("rates sorted", s.rows.map((r) => r.rate), [5, 12]);
eq("output tax", s.outputTax, 17 + 10.8);
eq("input tax", s.inputTax, 12);
eq("net payable", s.netPayable, 15.8);
eq("sales taxable total", s.totals.salesTaxable, 290);
const credit = g.buildSummary(new Map(), g.purchasesByRate([p1], pl1));
eq("input credit is negative", credit.netPayable, -12);
const withOrphan = g.buildSummary(orphan, pm);
eq("unallocated sorts last", withOrphan.rows.map((r) => r.rate), [12, -1]);
eq("empty summary", g.buildSummary(new Map(), new Map()).netPayable, 0);

// Registers
const reg = g.salesRegisterRows([sale2, sale1]);
eq("register sorted by date", reg.map((r) => r[0]), ["INV-1", "INV-2"]);
eq("register IST date (20:00Z = next day)", reg[0][1], "2026-10-11");
eq("register gstin normalised", reg[0][3], "27ABCDE1234F1Z5");
eq("register walk-in", reg[1][2], "Walk-in");
eq("register split mode", reg[1][10], "cash + upi");
eq("register columns match header", reg[0].length, g.SALES_CSV_HEADER.length);
const preg = g.purchaseRegisterRows([p1]);
eq("purchase register", preg[0], ["Sup", "27AAAAA0000A1Z5", "B-1", "2026-10-05", "100.00", "6.00", "6.00", "12.00", "112.00"]);
eq("purchase columns match header", preg[0].length, g.PURCHASE_CSV_HEADER.length);
eq("rate csv has total row", g.rateCsvRows(s).at(-1)[0], "Total");
eq("rate csv width", g.rateCsvRows(s)[0].length, g.RATE_CSV_HEADER.length);
eq("sales totals", g.salesTotals([sale1, sale2]), { count: 2, taxable: 290, cgst: 8.5, sgst: 8.5, igst: 10.8, total: 318 });
eq("purchase totals", g.purchaseTotals([p1]).total, 112);

{
  // a Rs 1120 return on a 12% item takes back 1000 taxable + 120 tax (60 + 60)
  const cn = g.creditNotesByRate([{ refund_amount: 1120, gst_percent: 12 }]);
  const net = g.netOfCreditNotes(new Map([[12, { taxable: 2000, cgst: 120, sgst: 120, igst: 0 }]]), cn);
  eq("credit note nets tax", [Math.round(net.get(12).taxable), Math.round(net.get(12).cgst), Math.round(net.get(12).sgst)], [1000, 60, 60]);
}

done();
