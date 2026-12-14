/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/gstr1.ts (GSTR-1 tables for the GST offline tool).   Run: node scripts/test-gstr1.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const g = load("src/lib/gstr1.ts");

// ---- periods (IST, not UTC)
const nov = g.filingPeriodRange({ type: "month", year: 2026, month: 11 });
eq("month starts at IST midnight", nov.start.toISOString(), "2026-10-31T18:30:00.000Z");
eq("month ends at next IST midnight", nov.end.toISOString(), "2026-11-30T18:30:00.000Z");
eq("month fp", [nov.fp, nov.key, nov.label], ["112026", "2026-11", "Nov 2026"]);
const dec = g.filingPeriodRange({ type: "month", year: 2026, month: 12 });
eq("december rolls the year", dec.end.toISOString(), "2026-12-31T18:30:00.000Z");
const q3 = g.filingPeriodRange({ type: "quarter", fyStartYear: 2026, quarter: 3 });
eq("Q3 = Oct-Dec, fp is the last month", [q3.start.toISOString(), q3.end.toISOString(), q3.fp], ["2026-09-30T18:30:00.000Z", "2026-12-31T18:30:00.000Z", "122026"]);
const q4 = g.filingPeriodRange({ type: "quarter", fyStartYear: 2026, quarter: 4 });
eq("Q4 = Jan-Mar of the next year", [q4.start.toISOString(), q4.fp, q4.label], ["2026-12-31T18:30:00.000Z", "032027", "Jan-Mar 2027"]);
eq("bad month rejected", g.filingPeriodRange({ type: "month", year: 2026, month: 13 }), null);
eq("parse keys", [g.parseFilingPeriodKey("2026-11"), g.parseFilingPeriodKey("2026-Q2"), g.parseFilingPeriodKey("x")], [{ type: "month", year: 2026, month: 11 }, { type: "quarter", fyStartYear: 2026, quarter: 2 }, null]);
eq("1 Dec 01:00 IST is a December invoice", g.gstDate("2026-11-30T19:30:00Z"), "01-Dec-2026");
eq("September is Sep, not Sept", g.gstDate("2026-09-05T06:00:00Z"), "05-Sep-2026");
eq("hsn cleaning", ["30049099", "3004", "300490", "3004 90 99", "004", "Test", "GTG2509", null].map(g.cleanHsn), ["30049099", "3004", "300490", "30049099", null, null, null, null]);

// ---- a small month: store in Maharashtra (27)
const STORE = "27AAAPL1234C1Z5";
const KA = "29AABCU9603R1ZM"; // Karnataka customer (interstate)
const MH = "27AABCT3518Q1ZV"; // Maharashtra customer (intrastate B2B)
const line = (o) => ({ medicine_name: "Dolo 650", hsn_code: "30049099", quantity: 1, free_quantity: 0, unit_price: 0, discount_percent: 0, gst_percent: 5, ...o });
const sale = (o) => ({ status: "completed", igst_amount: 0, customer: null, ...o });
const sales = [
  // walk-in, two rates; stored header is the truth (a bill discount already applied)
  sale({ id: 1, sale_number: "INV-20261102-0001", sale_date: "2026-11-02T05:00:00Z", subtotal: 190.48, cgst_amount: 9.52, sgst_amount: 9.52, total: 209.52,
    lines: [line({ quantity: 2, unit_price: 52.5 }), line({ medicine_name: "Shelcal", hsn_code: "21069099", quantity: 1, unit_price: 118, gst_percent: 18 })] }),
  // interstate B2B (IGST)
  sale({ id: 2, sale_number: "INV-20261103-0001", sale_date: "2026-11-03T05:00:00Z", subtotal: 1000, cgst_amount: 0, sgst_amount: 0, igst_amount: 50, total: 1050,
    customer: { name: "City Clinic", gst_number: KA.toLowerCase() }, lines: [line({ quantity: 10, unit_price: 105 })] }),
  // intrastate B2B, medicine without HSN, 1 free
  sale({ id: 3, sale_number: "INV-20261104-0001", sale_date: "2026-11-04T05:00:00Z", subtotal: 100, cgst_amount: 2.5, sgst_amount: 2.5, total: 105,
    customer: { name: "Mehta Nursing Home", gst_number: MH }, lines: [line({ medicine_name: "Odd Syrup", hsn_code: "Test", quantity: 1, free_quantity: 1, unit_price: 105 })] }),
  // cancelled: only counts in documents
  sale({ id: 4, sale_number: "INV-20261105-0001", sale_date: "2026-11-05T05:00:00Z", status: "cancelled", subtotal: 50, cgst_amount: 1.25, sgst_amount: 1.25, total: 52.5, lines: [line({ unit_price: 52.5 })] }),
  // nil-rated walk-in
  sale({ id: 5, sale_number: "INV-20261130-0001", sale_date: "2026-11-30T10:00:00Z", subtotal: 40, cgst_amount: 0, sgst_amount: 0, total: 40, lines: [line({ medicine_name: "Insulin", hsn_code: "30043110", unit_price: 40, gst_percent: 0 })] }),
];
const returns = [
  // walk-in return of one Dolo strip (5%, intrastate)
  { id: 10, return_number: "RET-20261106-0001", return_date: "2026-11-06T05:00:00Z", total_refund: 52.5, sale: { igst_amount: 0, customer: null }, lines: [{ medicine_name: "Dolo 650", hsn_code: "30049099", quantity: 1, refund_amount: 52.5, gst_percent: 5 }] },
  // B2B interstate return
  { id: 11, return_number: "RET-20261107-0001", return_date: "2026-11-07T05:00:00Z", total_refund: 105, sale: { igst_amount: 50, customer: { name: "City Clinic", gst_number: KA } }, lines: [{ medicine_name: "Dolo 650", hsn_code: "30049099", quantity: 1, refund_amount: 105, gst_percent: 5 }] },
];
const r = g.buildGstr1({ period: { label: nov.label, fp: nov.fp, key: nov.key }, storeGstin: STORE, sales, returns });

eq("B2B rows: one per invoice per rate, store-order", r.b2b.map((x) => [x[0], x[2], x[3], x[4], x[5], x[8], x[10], x[11]]), [
  [KA, "INV-20261103-0001", "03-Nov-2026", "1050.00", "29-Karnataka", "Regular B2B", 5, "1000.00"],
  [MH, "INV-20261104-0001", "04-Nov-2026", "105.00", "27-Maharashtra", "Regular B2B", 5, "100.00"],
]);
eq("B2B row has 13 template columns", r.b2b[0].length, g.B2B_HEADER.length);

// sale 1 split by line weight: Dolo taxable 100.00 (of 200) vs Shelcal 100.00 -> header 190.48 split 50/50
const b2cs = Object.fromEntries(r.b2cs.map((x) => [x[3], x]));
eq("B2CS at 5% = sale-1 share minus the walk-in return", b2cs[5][4], (190.48 / 2 - 52.5 / 1.05).toFixed(2));
eq("B2CS at 18% = sale-1 share", b2cs[18][4], (190.48 / 2).toFixed(2));
eq("B2CS nil rated", b2cs[0][4], "40.00");
eq("B2CS uses the store state and type OE", [b2cs[5][0], b2cs[5][1]], ["OE", "27-Maharashtra"]);

eq("CDNR: B2B credit note only", r.cdnr.map((x) => [x[0], x[2], x[3], x[4], x[5], x[7], x[8], x[10], x[11]]), [[KA, "RET-20261107-0001", "07-Nov-2026", "C", "29-Karnataka", "Regular B2B", "105.00", 5, "100.00"]]);
eq("CDNR row has 13 template columns", r.cdnr[0].length, g.CDNR_HEADER.length);

// reconciliation: tables add up to stored headers minus credit notes
const sum = (rows, i) => rows.reduce((t, x) => t + Number(x[i]), 0);
const headerTaxable = 190.48 + 1000 + 100 + 40;
const creditTaxable = 52.5 / 1.05 + 105 / 1.05;
eq("B2B + B2CS - CDNR = stored taxable - credits", (sum(r.b2b, 11) + sum(r.b2cs, 4) - sum(r.cdnr, 11)).toFixed(2), (headerTaxable - creditTaxable).toFixed(2));
eq("HSN B2B + B2C taxable = same net", (sum(r.hsnB2b, 6) + sum(r.hsnB2c, 6)).toFixed(2), (headerTaxable - creditTaxable).toFixed(2));
const storedTax = 9.52 * 2 + 50 + 2.5 * 2;
const creditTax = 52.5 - 52.5 / 1.05 + (105 - 105 / 1.05);
const hsnTax = [...r.hsnB2b, ...r.hsnB2c].reduce((t, x) => t + Number(x[7]) + Number(x[8]) + Number(x[9]), 0);
eq("HSN tax = stored tax - credit tax", hsnTax.toFixed(2), (storedTax - creditTax).toFixed(2));

const hsnB2b = Object.fromEntries(r.hsnB2b.map((x) => [`${x[0]}|${x[5]}`, x]));
eq("HSN B2B nets the interstate return (IGST)", [hsnB2b["30049099|5"][3], hsnB2b["30049099|5"][6], hsnB2b["30049099|5"][7]], [9, "900.00", "45.00"]);
eq("HSN B2B keeps the bad-HSN row with a blank code, counts the free unit", [hsnB2b["|5"][0], hsnB2b["|5"][3], hsnB2b["|5"][6]], ["", 2, "100.00"]);
eq("HSN uses a valid UQC and has Rate", [r.hsnB2c[0][2], r.hsnB2c[0].length], ["NOS-NUMBERS", g.HSN_HEADER.length]);

eq("docs: range, total incl. cancelled", r.docs, [
  ["Invoices for outward supply", "INV-20261102-0001", "INV-20261130-0001", 5, 1],
  ["Credit Note", "RET-20261106-0001", "RET-20261107-0001", 2, 0],
]);
eq("docSeries: website and desktop series", [g.docSeries("INV-20261210-0007"), g.docSeries("INV-D2-20261210-0007"), g.docSeries("ODD")], ["INV", "INV-D2", "ODD"]);
const twoSeries = g.buildGstr1({
  period: { label: nov.label, fp: nov.fp, key: nov.key },
  storeGstin: STORE,
  returns,
  sales: [
    ...sales,
    { ...sales[0], id: 901, sale_number: "INV-D2-20261105-0001", sale_date: "2026-11-05T06:00:00Z", status: "completed" },
    { ...sales[0], id: 902, sale_number: "INV-D2-20261106-0001", sale_date: "2026-11-06T06:00:00Z", status: "completed" },
  ],
});
eq("docs: one row per series (website first, then each computer)", twoSeries.docs.slice(0, 2), [
  ["Invoices for outward supply", "INV-20261102-0001", "INV-20261130-0001", 5, 1],
  ["Invoices for outward supply", "INV-D2-20261105-0001", "INV-D2-20261106-0001", 2, 0],
]);
const late = g.buildGstr1({ period: { label: nov.label, fp: nov.fp, key: nov.key }, storeGstin: STORE, returns, sales: [...sales, { ...sales[0], id: 903, sale_number: "INV-D1-20261130-0001", arrived_late: true }] });
eq("late offline bills are flagged with their numbers", late.checks.find((c) => c.code === "offline_arrived_late")?.refs, ["INV-D1-20261130-0001"]);
eq("counts", r.counts, { b2bInvoices: 2, b2cInvoices: 2, cancelled: 1, creditNotes: 2 });
eq("3B taxed taxable", r.gstr3b[0][1], (190.48 + 1000 + 100 - creditTaxable).toFixed(2));
eq("3B nil", r.gstr3b[1][1], "40.00");
eq("3B IGST net of the B2B return", r.gstr3b[0][2], (50 - 5).toFixed(2));

eq("checks: only the bad HSN", r.checks.map((c) => c.code), ["hsn_missing"]);
eq("bad HSN names the medicine and the bad value", r.checks[0].refs, ['Odd Syrup (HSN "Test")']);

// ---- problems surface as checks instead of guesses
const bad = g.buildGstr1({
  period: { label: "x", fp: "112026", key: "2026-11" },
  storeGstin: null,
  sales: [
    sale({ id: 7, sale_number: "A", sale_date: "2026-11-02T05:00:00Z", subtotal: 100, cgst_amount: 0, sgst_amount: 0, igst_amount: 5, total: 105, customer: { name: "Gone", gst_number: "" }, lines: [line({ unit_price: 105 })] }),
    sale({ id: 8, sale_number: "B", sale_date: "2026-11-02T06:00:00Z", subtotal: 10, cgst_amount: 0.25, sgst_amount: 0.25, total: 10.5, lines: [] }),
    sale({ id: 9, sale_number: "C", sale_date: "2026-11-02T07:00:00Z", subtotal: 10, cgst_amount: 0.25, sgst_amount: 0.25, total: 10.5, customer: { name: "Typo", gst_number: "27ABC" }, lines: [line({ unit_price: 10.5 })] }),
  ],
  returns: [{ id: 1, return_number: "R", return_date: "2026-11-03T05:00:00Z", total_refund: 500, sale: { igst_amount: 0, customer: null }, lines: [{ medicine_name: "X", hsn_code: "3004", quantity: 1, refund_amount: 500, gst_percent: 12 }] }],
});
eq("problem checks", bad.checks.map((c) => `${c.level}:${c.code}`), ["error:store_gstin", "warning:b2cs_negative", "error:no_lines", "error:igst_without_gstin", "warning:customer_gstin_invalid"]);
eq("no store GSTIN -> blank place of supply, not a guess", bad.b2cs[0][1], "");

const mismatch = g.buildGstr1({
  period: { label: "x", fp: "112026", key: "2026-11" },
  storeGstin: STORE,
  sales: [sale({ id: 1, sale_number: "M", sale_date: "2026-11-02T05:00:00Z", subtotal: 100, cgst_amount: 2.5, sgst_amount: 2.5, total: 105, customer: { name: "KA", gst_number: KA }, lines: [line({ unit_price: 105 })] })],
  returns: [],
});
eq("interstate customer billed with CGST/SGST is flagged", mismatch.checks.map((c) => c.code), ["tax_type_mismatch"]);
const nilInterstate = g.buildGstr1({
  period: { label: "x", fp: "112026", key: "2026-11" },
  storeGstin: STORE,
  sales: [sale({ id: 1, sale_number: "N", sale_date: "2026-11-02T05:00:00Z", subtotal: 40, cgst_amount: 0, sgst_amount: 0, total: 40, customer: { name: "KA", gst_number: KA }, lines: [line({ unit_price: 40, gst_percent: 0, hsn_code: "30043110" })] })],
  returns: [],
});
eq("a nil-rated bill to an interstate customer is not a mismatch", nilInterstate.checks.map((c) => c.code), []);

// old pricing era: unit_price was exclusive of GST; weights must follow that
const old = g.allocateSale(sale({ id: 1, sale_number: "O", sale_date: "2026-07-01T05:00:00Z", subtotal: 200, cgst_amount: 11.5, sgst_amount: 11.5, total: 223,
  lines: [line({ unit_price: 100, gst_percent: 5 }), line({ unit_price: 100, gst_percent: 18 })] }));
eq("old-era lines share taxable equally", old.map((l) => l.amt.taxable.toFixed(2)), ["100.00", "100.00"]);
eq("old-era tax split 5:18 (100*5% and 100*18%)", old.map((l) => (l.amt.cgst * 2).toFixed(2)), ["5.00", "18.00"]);

const freeOnly = g.allocateSale(sale({ id: 1, sale_number: "F", sale_date: "2026-11-02T05:00:00Z", subtotal: 0, cgst_amount: 0, sgst_amount: 0, total: 0,
  lines: [line({ quantity: 0, free_quantity: 2, unit_price: 0 })] }));
eq("a ₹0 bill (free items only) keeps its line at zero value", freeOnly.map((l) => [l.rate, l.amt.taxable]), [[5, 0]]);
eq("tax on a bill without any priced line is still a problem", g.allocateSale(sale({ id: 2, sale_number: "G", sale_date: "2026-11-02T05:00:00Z", subtotal: 10, cgst_amount: 0.25, sgst_amount: 0.25, total: 10.5,
  lines: [line({ quantity: 0, free_quantity: 1, unit_price: 0 })] })), null);

eq("csv quoting", g.toQuotedCsv(["a", "b"], [["x,y", 'q"z']]), '"a","b"\n"x,y","q""z"');

done();
