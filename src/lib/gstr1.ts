// GSTR-1 tables for the GST offline utility, built from the bills as stored. Pure (no I/O): tested by
// scripts/test-gstr1.cjs, loaded by lib/gstr1-data.ts, rendered by the Reports GST cards and the workbook route.
//
// Ground rules (each one fixes a real problem the older export had):
//  - Tax comes from each bill's STORED header (subtotal / cgst / sgst / igst = what was printed on the invoice),
//    spread over its lines by weight, exactly like lib/gst-summary.ts. So every table adds up to the sales register
//    and to Accounts > GST working paper to the paisa. Lines only decide the split (rate / HSN), never the amount.
//  - Periods are IST calendar months / FY quarters (an invoice dated 1 Dec IST must not land in November).
//  - B2B = the customer has a valid GSTIN. The DB only charges IGST when store and customer GSTINs are in different
//    states (migration 20261007170000), so unregistered sales are always intrastate B2CS and B2CL can't occur.
//  - Nothing is guessed silently: a missing HSN, a missing store GSTIN, a bill whose tax type disagrees with its
//    customer, etc. become `checks` the accountant sees, instead of a default like "3004".
//
// Column order follows the offline tool's Excel template (b2b, b2cs, cdnr, hsn(b2b), hsn(b2c), docs). The tool
// calculates tax itself from Rate + Place of supply, so the import sheets carry taxable value only; the tax amounts
// are in the Summary for the accountant to compare.

import { computeLineGst } from "@/lib/gst-calculations";
import { GST_STATES, normalizeGstin } from "@/lib/gst-states";

// ------------------------------------------------------------------------------------------------ inputs

export type Gstr1SaleLine = {
  medicine_name: string | null;
  hsn_code: string | null;
  quantity: number | string;
  free_quantity?: number | string | null;
  unit_price: number | string;
  discount_percent?: number | string | null;
  gst_percent: number | string | null;
};

export type Gstr1Sale = {
  id: number;
  sale_number: string;
  sale_date: string; // ISO timestamp
  status: string; // 'completed' | 'cancelled'
  subtotal: number | string;
  cgst_amount: number | string;
  sgst_amount: number | string;
  igst_amount?: number | string | null;
  total: number | string;
  customer: { name: string | null; gst_number: string | null } | null;
  lines: Gstr1SaleLine[];
  /** Offline (Windows app) bill that reached RxSync after this period ended. */
  arrived_late?: boolean;
};

export type Gstr1ReturnLine = {
  medicine_name: string | null;
  hsn_code: string | null;
  quantity: number | string;
  refund_amount: number | string; // GST-inclusive in both pricing eras (create_sale_return normalises)
  gst_percent: number | string | null;
};

export type Gstr1Return = {
  id: number;
  return_number: string;
  return_date: string; // ISO timestamp
  total_refund: number | string;
  sale: { igst_amount: number | string | null; customer: { name: string | null; gst_number: string | null } | null } | null;
  lines: Gstr1ReturnLine[];
};

// ------------------------------------------------------------------------------------------------ periods

/** A GST tax period: a calendar month, or an FY quarter under QRMP (Q1 = Apr-Jun ... Q4 = Jan-Mar of fyStartYear+1). */
export type FilingPeriod =
  | { type: "month"; year: number; month: number } // month 1-12
  | { type: "quarter"; fyStartYear: number; quarter: 1 | 2 | 3 | 4 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (v: number) => String(v).padStart(2, "0");
const istMidnight = (year: number, month1: number) => new Date(`${year}-${pad2(month1)}-01T00:00:00+05:30`);

/**
 * IST bounds [start, end) of a filing period, its GSTN `fp` code (MMYYYY; a quarter files under its LAST month)
 * and a label. Returns null for nonsense input.
 */
export function filingPeriodRange(period: FilingPeriod): { start: Date; end: Date; fp: string; label: string; key: string } | null {
  if (period.type === "month") {
    const { year, month } = period;
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 2017 || year > 2100) return null;
    const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
    return { start: istMidnight(year, month), end: istMidnight(next.y, next.m), fp: `${pad2(month)}${year}`, label: `${MONTHS[month - 1]} ${year}`, key: `${year}-${pad2(month)}` };
  }
  const { fyStartYear: fy, quarter: q } = period;
  if (!Number.isInteger(fy) || fy < 2017 || fy > 2100 || ![1, 2, 3, 4].includes(q)) return null;
  const startMonth = [4, 7, 10, 1][q - 1];
  const year = q === 4 ? fy + 1 : fy;
  const endMonth = startMonth + 2;
  const next = endMonth === 12 ? { y: year + 1, m: 1 } : { y: year, m: endMonth + 1 };
  return {
    start: istMidnight(year, startMonth),
    end: istMidnight(next.y, next.m),
    fp: `${pad2(endMonth)}${year}`,
    label: `${MONTHS[startMonth - 1]}-${MONTHS[endMonth - 1]} ${year}`,
    key: `${fy}-Q${q}`,
  };
}

/** "2026-11" or "2026-Q3" (FY start year) -> FilingPeriod. */
export function parseFilingPeriodKey(key: string | null | undefined): FilingPeriod | null {
  const m = /^(\d{4})-(\d{2})$/.exec(key ?? "");
  if (m) return { type: "month", year: Number(m[1]), month: Number(m[2]) };
  const q = /^(\d{4})-Q([1-4])$/.exec(key ?? "");
  if (q) return { type: "quarter", fyStartYear: Number(q[1]), quarter: Number(q[2]) as 1 | 2 | 3 | 4 };
  return null;
}

/** dd-mmm-yyyy in IST, the offline tool's date format (fixed month names: ICU writes "Sept" for en-GB). */
export function gstDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3_600_000);
  return `${pad2(d.getUTCDate())}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}

// ------------------------------------------------------------------------------------------------ helpers

const n = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function posOf(gstin: string | null): string {
  if (!gstin) return "";
  const code = gstin.slice(0, 2);
  return `${code}-${GST_STATES[code] ?? "State"}`;
}

/** 4, 6 or 8 digits (spaces/dots removed), else null. */
export function cleanHsn(v: string | null | undefined): string | null {
  const s = (v ?? "").replace(/[\s.]/g, "");
  return /^(\d{4}|\d{6}|\d{8})$/.test(s) ? s : null;
}

/** Every row uses NOS-NUMBERS: always a valid UQC, and the app's unit labels are free text ("bott", "stri"...). */
export const UQC = "NOS-NUMBERS";

/** Series of a document number: "INV-20261210-0007" → "INV", "INV-D2-20261210-0007" → "INV-D2". */
export function docSeries(number: string): string {
  return number.replace(/-\d{8}-\d+$/, "") || number;
}

/** Groups documents by series, the website's own series first, then by name. */
function groupBySeries<T>(items: T[], numberOf: (item: T) => string): T[][] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = docSeries(numberOf(item));
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a.length !== b.length ? a.length - b.length : a < b ? -1 : a > b ? 1 : 0))
    .map(([, list]) => list);
}

type Tax = { taxable: number; cgst: number; sgst: number; igst: number };
const zeroTax = (): Tax => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0 });
const addTax = (a: Tax, b: Tax, sign = 1) => {
  a.taxable += sign * b.taxable;
  a.cgst += sign * b.cgst;
  a.sgst += sign * b.sgst;
  a.igst += sign * b.igst;
};

/** The bill's stored header tax spread over its lines (taxable by taxable weight, tax by tax weight). */
export function allocateSale(sale: Gstr1Sale): { line: Gstr1SaleLine; rate: number; amt: Tax }[] | null {
  const head: Tax = { taxable: n(sale.subtotal), cgst: n(sale.cgst_amount), sgst: n(sale.sgst_amount), igst: n(sale.igst_amount) };
  const raw = sale.lines.map((line) => {
    const { lineTaxable, lineGst } = computeLineGst(
      { quantity: n(line.quantity), unit_price: n(line.unit_price), discount_percent: n(line.discount_percent), gst_percent: n(line.gst_percent) },
      sale.sale_date,
    );
    return { line, rate: n(line.gst_percent), taxable: lineTaxable, tax: lineGst };
  });
  const sumTaxable = raw.reduce((t, l) => t + l.taxable, 0);
  const sumTax = raw.reduce((t, l) => t + l.tax, 0);
  if (raw.length === 0) return null;
  if (sumTaxable <= 0) {
    // A ₹0 bill (only free / fully discounted items) is fine: keep its lines (HSN quantities) at zero value.
    // Tax on a header without any priced line can't be placed, so that one is still a problem.
    if (head.taxable === 0 && head.cgst === 0 && head.sgst === 0 && head.igst === 0) {
      return raw.map((l) => ({ line: l.line, rate: l.rate, amt: zeroTax() }));
    }
    return null;
  }
  return raw.map((l) => {
    const wT = l.taxable / sumTaxable;
    const wX = sumTax > 0 ? l.tax / sumTax : wT;
    return { line: l.line, rate: l.rate, amt: { taxable: head.taxable * wT, cgst: head.cgst * wX, sgst: head.sgst * wX, igst: head.igst * wX } };
  });
}

// ------------------------------------------------------------------------------------------------ output

export type Gstr1Check = { level: "error" | "warning"; code: string; message: string; refs?: string[] };

export type Gstr1 = {
  period: { label: string; fp: string; key: string };
  storeGstin: string | null;
  b2b: (string | number)[][];
  b2cs: (string | number)[][];
  cdnr: (string | number)[][];
  hsnB2b: (string | number)[][];
  hsnB2c: (string | number)[][];
  docs: (string | number)[][];
  /** Tax per section for the accountant (import sheets carry taxable value only). */
  summary: (string | number)[][];
  gstr3b: (string | number)[][];
  checks: Gstr1Check[];
  counts: { b2bInvoices: number; b2cInvoices: number; cancelled: number; creditNotes: number };
};

export const B2B_HEADER = ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"];
export const B2CS_HEADER = ["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"];
export const CDNR_HEADER = ["GSTIN/UIN of Recipient", "Receiver Name", "Note Number", "Note Date", "Note Type", "Place Of Supply", "Reverse Charge", "Note Supply Type", "Note Value", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount"];
export const HSN_HEADER = ["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount"];
export const DOCS_HEADER = ["Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled"];
export const SUMMARY_HEADER = ["Section", "Rate", "Taxable Value", "IGST", "CGST", "SGST", "Total tax"];
export const GSTR3B_HEADER = ["Nature of Supplies (3.1)", "Total Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax", "Cess"];

const money = (v: number) => r2(v).toFixed(2);
const qty = (v: number) => Math.round(v * 1000) / 1000;

export function buildGstr1(input: {
  period: { label: string; fp: string; key: string };
  storeGstin: string | null;
  sales: Gstr1Sale[];
  returns: Gstr1Return[];
}): Gstr1 {
  const checks: Gstr1Check[] = [];
  const storeGstin = normalizeGstin(input.storeGstin);
  const storePos = posOf(storeGstin);
  const storeState = storeGstin?.slice(0, 2) ?? null;
  if (!storeGstin) {
    checks.push({
      level: "error",
      code: "store_gstin",
      message: input.storeGstin
        ? `The store GSTIN "${input.storeGstin}" is not a valid GSTIN. Fix it in Settings > Store; Place of Supply is left blank until then.`
        : "The store has no GSTIN. GSTR-1 is only for registered stores: add it in Settings > Store (Place of Supply is left blank until then).",
    });
  }

  const completed = input.sales.filter((s) => s.status === "completed");
  const badHsn = new Map<string, string>(); // medicine -> raw hsn
  const noLines: string[] = [];
  const igstNoGstin: string[] = [];
  const taxTypeMismatch: string[] = [];
  const invalidCustomerGstin = new Set<string>();

  const b2bRows = new Map<string, { sale: Gstr1Sale; gstin: string; rate: number; amt: Tax }>();
  const b2cs = new Map<number, Tax>();
  const hsn = { b2b: new Map<string, { hsn: string; rate: number; qty: number; amt: Tax }>(), b2c: new Map<string, { hsn: string; rate: number; qty: number; amt: Tax }>() };
  const section = { b2b: zeroTax(), b2c: zeroTax(), cdnr: zeroTax(), b2cCredits: zeroTax() };
  const byRate3b = { taxed: zeroTax(), nil: zeroTax() };
  let b2bInvoices = 0;
  let b2cInvoices = 0;

  const addHsn = (bucket: "b2b" | "b2c", rawHsn: string | null, medicine: string | null, rate: number, q: number, amt: Tax, sign: number) => {
    const code = cleanHsn(rawHsn);
    if (!code) badHsn.set(medicine || "(unnamed medicine)", rawHsn ?? "");
    const key = `${code ?? ""}|${rate}`;
    const cur = hsn[bucket].get(key) ?? { hsn: code ?? "", rate, qty: 0, amt: zeroTax() };
    cur.qty += sign * q;
    addTax(cur.amt, amt, sign);
    hsn[bucket].set(key, cur);
  };
  const add3b = (rate: number, amt: Tax, sign: number) => addTax(rate > 0 ? byRate3b.taxed : byRate3b.nil, amt, sign);

  for (const sale of completed) {
    const rawGstin = sale.customer?.gst_number?.trim() || null;
    const gstin = normalizeGstin(rawGstin);
    if (rawGstin && !gstin) invalidCustomerGstin.add(`${sale.customer?.name ?? "?"} (${rawGstin})`);
    const igst = n(sale.igst_amount) > 0;
    if (igst && !gstin) igstNoGstin.push(sale.sale_number);
    // Only a bill that charged tax shows its type; a nil-rated interstate bill has no IGST and is fine.
    const taxed = n(sale.cgst_amount) + n(sale.sgst_amount) + n(sale.igst_amount) > 0;
    if (gstin && storeState && taxed) {
      const interstate = gstin.slice(0, 2) !== storeState;
      if (interstate !== igst) taxTypeMismatch.push(sale.sale_number);
    }

    const lines = allocateSale(sale);
    if (!lines) {
      noLines.push(sale.sale_number);
      continue;
    }
    if (gstin) b2bInvoices++;
    else b2cInvoices++;

    for (const { line, rate, amt } of lines) {
      const q = n(line.quantity) + n(line.free_quantity);
      add3b(rate, amt, 1);
      if (gstin) {
        const key = `${sale.id}|${rate}`;
        const cur = b2bRows.get(key) ?? { sale, gstin, rate, amt: zeroTax() };
        addTax(cur.amt, amt);
        b2bRows.set(key, cur);
        addTax(section.b2b, amt);
        addHsn("b2b", line.hsn_code, line.medicine_name, rate, q, amt, 1);
      } else {
        const cur = b2cs.get(rate) ?? zeroTax();
        addTax(cur, amt);
        b2cs.set(rate, cur);
        addTax(section.b2c, amt);
        addHsn("b2c", line.hsn_code, line.medicine_name, rate, q, amt, 1);
      }
    }
  }

  // Credit notes: B2B ones are reported in CDNR; B2C ones reduce the same B2CS rate (no separate table for them).
  const cdnrRows = new Map<string, { ret: Gstr1Return; gstin: string; name: string; rate: number; amt: Tax }>();
  for (const ret of input.returns) {
    const gstin = normalizeGstin(ret.sale?.customer?.gst_number);
    const igst = n(ret.sale?.igst_amount) > 0;
    for (const line of ret.lines) {
      const rate = n(line.gst_percent);
      const refund = n(line.refund_amount);
      const taxable = refund / (1 + rate / 100);
      const tax = refund - taxable;
      const amt: Tax = igst ? { taxable, cgst: 0, sgst: 0, igst: tax } : { taxable, cgst: tax / 2, sgst: tax / 2, igst: 0 };
      add3b(rate, amt, -1);
      if (gstin) {
        const key = `${ret.id}|${rate}`;
        const cur = cdnrRows.get(key) ?? { ret, gstin, name: ret.sale?.customer?.name ?? "", rate, amt: zeroTax() };
        addTax(cur.amt, amt);
        cdnrRows.set(key, cur);
        addTax(section.cdnr, amt);
        addHsn("b2b", line.hsn_code, line.medicine_name, rate, n(line.quantity), amt, -1);
      } else {
        const cur = b2cs.get(rate) ?? zeroTax();
        addTax(cur, amt, -1);
        b2cs.set(rate, cur);
        addTax(section.b2cCredits, amt);
        addHsn("b2c", line.hsn_code, line.medicine_name, rate, n(line.quantity), amt, -1);
      }
    }
  }

  // ---- rows
  const sortByRate = <T extends { rate: number }>(a: T, b: T) => a.rate - b.rate;
  const b2b = [...b2bRows.values()]
    .sort((a, b) => (a.sale.sale_date < b.sale.sale_date ? -1 : a.sale.sale_date > b.sale.sale_date ? 1 : a.sale.id - b.sale.id || a.rate - b.rate))
    .map((r) => [r.gstin, r.sale.customer?.name ?? "", r.sale.sale_number, gstDate(r.sale.sale_date), money(n(r.sale.total)), posOf(r.gstin), "N", "", "Regular B2B", "", r.rate, money(r.amt.taxable), "0.00"]);

  const b2csRows = [...b2cs.entries()]
    .map(([rate, amt]) => ({ rate, amt }))
    .filter((r) => Math.abs(r.amt.taxable) >= 0.005)
    .sort(sortByRate);
  for (const r of b2csRows) {
    if (r.amt.taxable < 0) {
      checks.push({ level: "warning", code: "b2cs_negative", message: `B2CS at ${r.rate}% is negative (${money(r.amt.taxable)}): credit notes this period exceed sales at that rate. The offline tool may not accept a negative value; your accountant may need to adjust an earlier period instead.` });
    }
  }
  const b2csOut = b2csRows.map((r) => ["OE", storePos, "", r.rate, money(r.amt.taxable), "0.00", ""]);

  const cdnr = [...cdnrRows.values()]
    .sort((a, b) => (a.ret.return_date < b.ret.return_date ? -1 : a.ret.return_date > b.ret.return_date ? 1 : a.ret.id - b.ret.id || a.rate - b.rate))
    .map((r) => [r.gstin, r.name, r.ret.return_number, gstDate(r.ret.return_date), "C", posOf(r.gstin), "N", "Regular B2B", money(n(r.ret.total_refund)), "", r.rate, money(r.amt.taxable), "0.00"]);

  const hsnRows = (bucket: "b2b" | "b2c") =>
    [...hsn[bucket].values()]
      .filter((h) => Math.abs(h.amt.taxable) >= 0.005 || Math.abs(h.qty) > 0)
      .sort((a, b) => (a.hsn < b.hsn ? -1 : a.hsn > b.hsn ? 1 : a.rate - b.rate))
      .map((h) => {
        const tax = h.amt.cgst + h.amt.sgst + h.amt.igst;
        return [h.hsn, "", UQC, qty(h.qty), money(h.amt.taxable + tax), h.rate, money(h.amt.taxable), money(h.amt.igst), money(h.amt.cgst), money(h.amt.sgst), "0.00"];
      });

  // ---- documents issued (Table 13). Invoice numbers restart daily (INV-YYYYMMDD-NNNN), so one row spans the period.
  // One row per series: the website's INV-… and each desktop computer's offline INV-D<n>-… series.
  const docs: (string | number)[][] = [];
  const cancelled = input.sales.filter((s) => s.status === "cancelled").length;
  const bySale = (a: Gstr1Sale, b: Gstr1Sale) => (a.sale_date < b.sale_date ? -1 : a.sale_date > b.sale_date ? 1 : a.id - b.id);
  for (const group of groupBySeries(input.sales, (s) => s.sale_number)) {
    const list = [...group].sort(bySale);
    const seriesCancelled = list.filter((s) => s.status === "cancelled").length;
    docs.push(["Invoices for outward supply", list[0].sale_number, list[list.length - 1].sale_number, list.length, seriesCancelled]);
  }
  const rets = [...input.returns].sort((a, b) => (a.return_date < b.return_date ? -1 : a.return_date > b.return_date ? 1 : a.id - b.id));
  if (rets.length) docs.push(["Credit Note", rets[0].return_number, rets[rets.length - 1].return_number, rets.length, 0]);

  // ---- summary + 3B
  const sumRow = (label: string, rate: number | string, a: Tax, sign = 1) => [label, rate, money(sign * a.taxable), money(sign * a.igst), money(sign * a.cgst), money(sign * a.sgst), money(sign * (a.igst + a.cgst + a.sgst))];
  const net = zeroTax();
  addTax(net, section.b2b);
  addTax(net, section.b2c);
  addTax(net, section.cdnr, -1);
  addTax(net, section.b2cCredits, -1);
  const summary = [
    sumRow("B2B invoices (table 4)", "all", section.b2b),
    sumRow("B2C sales before credit notes (table 7)", "all", section.b2c),
    sumRow("B2C credit notes, netted into B2CS", "all", section.b2cCredits, -1),
    sumRow("B2B credit notes (table 9B, CDNR)", "all", section.cdnr, -1),
    sumRow("Net outward supplies", "all", net),
    ...[...b2cs.entries()].sort((a, b) => a[0] - b[0]).map(([rate, a]) => sumRow("B2CS net", `${rate}%`, a)),
  ];
  const gstr3b = [
    ["(a) Outward taxable supplies (other than zero rated, nil rated and exempted)", money(byRate3b.taxed.taxable), money(byRate3b.taxed.igst), money(byRate3b.taxed.cgst), money(byRate3b.taxed.sgst), "0.00"],
    ["(c) Other outward supplies (Nil rated, exempted)", money(byRate3b.nil.taxable), "0.00", "0.00", "0.00", "0.00"],
  ];

  // ---- checks
  if (badHsn.size) {
    const refs = [...badHsn.entries()].map(([m, raw]) => (raw ? `${m} (HSN "${raw}")` : `${m} (no HSN)`)).sort();
    checks.push({ level: "error", code: "hsn_missing", message: `${badHsn.size} medicine(s) sold this period have a missing or invalid HSN code (needs 4, 6 or 8 digits). Their rows have a blank HSN in the HSN sheets: fix them in Inventory, then download again.`, refs });
  }
  const lateOffline = input.sales.filter((s) => s.arrived_late).map((s) => s.sale_number);
  if (lateOffline.length) checks.push({ level: "warning", code: "offline_arrived_late", message: `${lateOffline.length} bill(s) made on the Windows app without internet reached RxSync after this month ended. They belong to this month (their bill date). If this month's GSTR-1 is already filed, ask your accountant to add them in the next return.`, refs: lateOffline });
  if (noLines.length) checks.push({ level: "error", code: "no_lines", message: `${noLines.length} bill(s) have no item lines, so their tax could not be placed under a rate. They are left out of every table.`, refs: noLines });
  if (igstNoGstin.length) checks.push({ level: "error", code: "igst_without_gstin", message: `${igstNoGstin.length} bill(s) carry IGST but the customer no longer has a valid GSTIN, so they are reported as B2CS at the store's state. Restore the customer's GSTIN or ask your accountant.`, refs: igstNoGstin });
  if (taxTypeMismatch.length) checks.push({ level: "warning", code: "tax_type_mismatch", message: `${taxTypeMismatch.length} B2B bill(s) charge tax (CGST+SGST vs IGST) differently from what the customer's GSTIN state implies (the GSTIN was probably changed after billing). The offline tool decides the tax type from Place of Supply, so check these bills.`, refs: taxTypeMismatch });
  if (invalidCustomerGstin.size) checks.push({ level: "warning", code: "customer_gstin_invalid", message: `${invalidCustomerGstin.size} customer(s) have a GSTIN that is not valid, so their bills are reported as B2C.`, refs: [...invalidCustomerGstin].sort() });

  return {
    period: input.period,
    storeGstin,
    b2b,
    b2cs: b2csOut,
    cdnr,
    hsnB2b: hsnRows("b2b"),
    hsnB2c: hsnRows("b2c"),
    docs,
    summary,
    gstr3b,
    checks,
    counts: { b2bInvoices, b2cInvoices, cancelled, creditNotes: input.returns.length },
  };
}

/** CSV with every cell quoted (Excel-safe, commas in names). */
export function toQuotedCsv(header: string[], rows: (string | number)[][]): string {
  const q = (c: string | number) => `"${String(c).replace(/"/g, '""')}"`;
  return [header, ...rows].map((r) => r.map(q).join(",")).join("\n");
}
