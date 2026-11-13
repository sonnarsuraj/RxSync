"use server";

import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { normalizeGstin, placeOfSupply } from "@/lib/gst-states";
import { computeLineGst, type GstLineItem } from "@/lib/gst-calculations";
import { getStartOfTodayIST } from "@/lib/date-utils";

/** One joined `sale_items` row as the report queries select it (PostgREST types the join loosely, so the shape is stated here). */
type SaleItemRow = GstLineItem & { medicines?: { name?: string; hsn_code?: string | null; unit_label?: string } | null; line_total?: number | null; free_quantity?: number | null };

// A checkout-level discount (sales.discount_amount, the "Discount (₹ or %)"
// field on the Billing screen) reduces every line proportionally, exactly
// mirroring create_sale's own post-loop proration (harden_create_sale.sql:
// v_discount_ratio := p_discount_amount / v_total; v_cgst *= 1 - ratio; ...).
// Ignoring this — as this file's GST exports did before this fix — silently
// overstates taxable value/tax by the discount's share on every discounted
// sale, which is a real, common case (not an edge case) in this app.
function computeSaleDiscountRatio(discountAmount: number | null, preDiscountTotal: number): number {
  const amount = discountAmount || 0;
  if (amount <= 0 || preDiscountTotal <= 0) return 0;
  return Math.min(amount / preDiscountTotal, 1);
}

// One sale's line items, each already adjusted for both the pricing-era
// formula AND this sale's own checkout-level discount ratio — the single
// source every GST export branch below should read from, so none of them
// can independently drift out of sync with create_sale's real math again.
function computeAdjustedSaleLines<T extends GstLineItem>(sale: { sale_date: string; discount_amount: number | null }, items: T[]) {
  const raw = items.map((item) => ({ item, ...computeLineGst(item, sale.sale_date) }));
  const preDiscountTotal = raw.reduce((sum, l) => sum + l.lineInclusive, 0);
  const ratio = computeSaleDiscountRatio(sale.discount_amount, preDiscountTotal);
  return raw.map((l) => ({
    item: l.item,
    taxable: l.lineTaxable * (1 - ratio),
    gst: l.lineGst * (1 - ratio),
  }));
}

// sale_return_items.refund_amount is always GST-inclusive regardless of the
// original sale's pricing era — create_sale_return normalizes old-era lines
// to an inclusive figure before proration (see 20260721111347's v_raw_full_value),
// so deriving taxable/GST back out of it never needs an era branch, unlike
// the sale-side helpers above.
function computeReturnLineGst(refundAmount: number, gstPercent: number | null) {
  const rate = gstPercent || 0;
  const taxable = refundAmount / (1 + rate / 100);
  return { taxable, gst: refundAmount - taxable };
}

// GSTR-1 is filed for a fixed government tax period — a calendar month, or a
// quarter under the QRMP scheme (opt-in, but the GST portal auto-defaults
// smaller taxpayers into it) — never an arbitrary rolling window. Filing a
// return whose declared period (`fp`) doesn't match the actual invoice dates
// inside it is a real filing error, not just an inaccuracy: GSTN validates
// every invoice date falls within the declared period. QRMP quarters are
// financial-year aligned (Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar), not calendar
// quarters, and the GSTN convention for a quarterly fp is the LAST month of
// the quarter (e.g. Jul-Sep files as fp "092026", not "072026").
export type FilingPeriod =
  | { type: "month"; year: number; month: number } // month: 1-12
  | { type: "quarter"; fyStartYear: number; quarter: 1 | 2 | 3 | 4 }; // quarter: 1=Apr-Jun,2=Jul-Sep,3=Oct-Dec,4=Jan-Mar(fyStartYear+1)

function resolveFilingPeriod(period: FilingPeriod): { startDate: Date; endDate: Date; fp: string } {
  if (period.type === "month") {
    const startDate = new Date(Date.UTC(period.year, period.month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(period.year, period.month, 0, 23, 59, 59, 999));
    return { startDate, endDate, fp: `${String(period.month).padStart(2, "0")}${period.year}` };
  }
  // 1-indexed calendar start/end month per FY-aligned quarter — none of these
  // wrap past December (even Q3's Oct-Dec), so no year-rollover math is needed
  // beyond Q4 itself already being placed in fyStartYear + 1.
  const quarterMonths: Record<1 | 2 | 3 | 4, { start: number; end: number }> = {
    1: { start: 4, end: 6 }, // Apr-Jun
    2: { start: 7, end: 9 }, // Jul-Sep
    3: { start: 10, end: 12 }, // Oct-Dec
    4: { start: 1, end: 3 }, // Jan-Mar (falls in fyStartYear + 1)
  };
  const { start: startMonth, end: endMonth } = quarterMonths[period.quarter];
  const calendarYearAtStart = period.quarter === 4 ? period.fyStartYear + 1 : period.fyStartYear;
  const startDate = new Date(Date.UTC(calendarYearAtStart, startMonth - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(calendarYearAtStart, endMonth, 0, 23, 59, 59, 999));
  return { startDate, endDate, fp: `${String(endMonth).padStart(2, "0")}${calendarYearAtStart}` };
}

export async function getDetailedSalesCSV(days: number) {
  const supabase = await createClient();
  
  const startDate = getStartOfTodayIST();
  startDate.setDate(startDate.getDate() - (days - 1));

  const { data: sales, error } = await supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total,
      payment_mode,
      cash_portion,
      round_off,
      status,
      customers (name),
      sale_items (
        id,
        quantity,
        unit_price,
        line_total,
        gst_percent,
        medicines (name)
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .order("sale_date", { ascending: false });

  if (error) {
    console.error("Failed to fetch detailed sales", error);
    throw new Error("Failed to fetch detailed sales");
  }

  // Generate CSV content
  const headers = [
    "Sale Number",
    "Sale Date",
    "Customer",
    "Medicine",
    "Quantity",
    "Unit Price",
    "GST %",
    "Line Total",
    "Sale Subtotal",
    "Sale Discount",
    "Sale CGST",
    "Sale SGST",
    "Sale IGST",
    "Sale Grand Total",
    "Payment Mode",
    "Round Off",
    "Cash Part (split payment)"
  ];
  
  const rows: string[] = [];
  rows.push(headers.map(h => `"${h}"`).join(","));

  for (const sale of sales ?? []) {
    const customerName = sale.customers ? (sale.customers as unknown as { name: string }).name : "Walk-in";
    const date = new Date(sale.sale_date).toLocaleString("en-IN");
    
    // Check if sale has items
    const items = sale.sale_items as unknown as SaleItemRow[];
    if (items && items.length > 0) {
      for (const item of items) {
        const medicineName = item.medicines ? item.medicines.name : "Unknown";
        const row = [
          sale.sale_number,
          date,
          customerName,
          medicineName,
          item.quantity,
          item.unit_price,
          item.gst_percent,
          item.line_total,
          sale.subtotal,
          sale.discount_amount,
          sale.cgst_amount,
          sale.sgst_amount,
          sale.igst_amount,
          sale.total,
          sale.payment_mode,
          sale.round_off ?? 0,
          sale.cash_portion ?? ""
        ];
        rows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
      }
    } else {
      // Sale with no items in DB (shouldn't happen but just in case)
      const row = [
        sale.sale_number,
        date,
        customerName,
        "-",
        "-",
        "-",
        "-",
        "-",
        sale.subtotal,
        sale.discount_amount,
        sale.cgst_amount,
        sale.sgst_amount,
        sale.igst_amount,
        sale.total,
        sale.payment_mode,
        sale.round_off ?? 0,
        sale.cash_portion ?? ""
      ];
      rows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  }

  return rows.join("\n");
}

// One store's returns in a period, in the same {gst rate, hsn, taxable, gst}
// shape the sales-side rate/HSN maps use — B2CS credit notes are netted
// straight into the B2C/HSN aggregates below (GSTN convention: only large
// B2CL/export credit notes get their own CDNUR table; a routine small-value
// pharmacy return reduces that period's B2CS figures directly — see the
// return-derivation comment on computeReturnLineGst above).
async function fetchReturnLines(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storeId: number | null,
  startDate: Date,
  endDate: Date,
) {
  let query = supabase
    .from("sale_return_items")
    .select(`
      quantity,
      refund_amount,
      sale_items!inner ( gst_percent, sales!inner ( igst_amount, customers ( gst_number ) ) ),
      medicines ( hsn_code, name, unit_label ),
      sale_returns!inner ( return_date, store_id )
    `)
    .gte("sale_returns.return_date", startDate.toISOString())
    .lte("sale_returns.return_date", endDate.toISOString());
  if (storeId) query = query.eq("sale_returns.store_id", storeId);

  const { data } = await query.returns<
    {
      quantity: number;
      refund_amount: number;
      sale_items: { gst_percent: number | null; sales: { igst_amount: number | null; customers: { gst_number: string | null } | null } | null };
      medicines: { hsn_code: string | null; name: string | null; unit_label: string | null } | null;
    }[]
  >();

  return (data ?? []).map((row) => {
    const { taxable, gst } = computeReturnLineGst(row.refund_amount, row.sale_items?.gst_percent ?? null);
    return {
      gstPercent: row.sale_items?.gst_percent || 0,
      hsn: row.medicines?.hsn_code?.trim() || "3004",
      desc: row.medicines?.name || "Medicines",
      unitLabel: row.medicines?.unit_label || "",
      quantity: row.quantity,
      taxable,
      gst,
      // Same side as the original bill: an interstate bill's return reverses IGST.
      interstate: Number(row.sale_items?.sales?.igst_amount ?? 0) > 0,
      b2b: Boolean(normalizeGstin(row.sale_items?.sales?.customers?.gst_number)),
    };
  });
}

// GST filing exports: same roles that can see purchase cost (owner/pharmacist/accountant/platform_admin).
// Checked here, not only by hiding the tab, so staff can't call the action directly.
async function requireGstExporter() {
  const profile = await getCurrentProfile();
  if (!profile || !canViewPurchaseCost(profile.role)) throw new Error("Not authorized to export GST reports.");
}

export async function getGSTRReportCSV(exportType: "b2b" | "b2c" | "hsn" | "gstr3b" | "docissue", period: FilingPeriod) {
  await requireGstExporter();
  const supabase = await createClient();
  const { startDate, endDate } = resolveFilingPeriod(period);

  const { data: userRes } = await supabase.auth.getUser();
  const { data: userProfile } = userRes?.user
    ? await supabase.from("profiles").select("store_id").eq("id", userRes.user.id).single()
    : { data: null };
  const storeId = userProfile?.store_id ?? null;

  let salesQuery = supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total,
      payment_mode,
      status,
      customers (
        name,
        phone,
        address,
        gst_number
      ),
      sale_items (
        id,
        quantity,
        free_quantity,
        unit_price,
        line_total,
        discount_percent,
        gst_percent,
        medicines (
          id,
          name,
          hsn_code,
          unit_label
        )
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .lte("sale_date", endDate.toISOString())
    .order("sale_date", { ascending: false });
  if (storeId) salesQuery = salesQuery.eq("store_id", storeId);

  const { data: sales, error } = await salesQuery;

  if (error) {
    console.error("Failed to fetch sales for GSTR export:", error);
    throw new Error(`Failed to fetch sales for GSTR export: ${error.message || "Query error"}`);
  }

  const { data: store } = storeId
    ? await supabase.from("stores").select("gstin, address").eq("id", storeId).maybeSingle()
    : { data: null };

  const storeGstin = store?.gstin || "Unregistered";
  const stateCode = storeGstin.length >= 2 && !isNaN(Number(storeGstin.slice(0, 2)))
    ? `${storeGstin.slice(0, 2)}-State`
    : "27-Maharashtra";

  const rows: string[] = [];
  const csv = (cells: (string | number)[]) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",");

  // A sale is B2B when its customer has a valid GSTIN (captured on the
  // customer since 2026-10-01); interstate when the sales_apply_place_of_supply
  // trigger moved its tax to IGST.
  const saleGstin = (sale: { customers: unknown }) =>
    normalizeGstin((sale.customers as { gst_number?: string | null } | null)?.gst_number);
  const isInterstate = (sale: { igst_amount?: number | null }) => Number(sale.igst_amount ?? 0) > 0;
  const gstDate = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
      .format(new Date(iso))
      .replace(/ /g, "-");

  if (exportType === "b2b") {
    const headers = [
      "GSTIN/UIN of Recipient",
      "Receiver Name",
      "Invoice Number",
      "Invoice Date",
      "Invoice Value",
      "Place Of Supply",
      "Reverse Charge",
      "Applicable % of Tax Rate",
      "Invoice Type",
      "Rate",
      "Taxable Value",
      "Integrated Tax Amount",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    // One row per invoice per tax rate (GSTR-1 table 4A shape). B2B credit
    // notes belong in CDNR, which this export doesn't build; they are left
    // out here rather than netted (see the b2c branch).
    for (const sale of sales ?? []) {
      const gstin = saleGstin(sale);
      if (!gstin) continue;
      const items = (sale.sale_items as unknown as SaleItemRow[]) ?? [];
      const byRate = new Map<number, { taxable: number; gst: number }>();
      for (const { item, taxable, gst } of computeAdjustedSaleLines(sale, items)) {
        const rate = item.gst_percent || 0;
        const cur = byRate.get(rate) ?? { taxable: 0, gst: 0 };
        byRate.set(rate, { taxable: cur.taxable + taxable, gst: cur.gst + gst });
      }
      const inter = isInterstate(sale);
      for (const [rate, v] of byRate.entries()) {
        rows.push(csv([
          gstin,
          (sale.customers as { name?: string } | null)?.name ?? "",
          sale.sale_number,
          gstDate(sale.sale_date),
          Number(sale.total).toFixed(2),
          placeOfSupply(gstin) ?? "",
          "N",
          "",
          "Regular B2B",
          rate,
          v.taxable.toFixed(2),
          inter ? v.gst.toFixed(2) : "0.00",
          inter ? "0.00" : (v.gst / 2).toFixed(2),
          inter ? "0.00" : (v.gst / 2).toFixed(2),
          "0.00",
        ]));
      }
    }
  } else if (exportType === "b2c") {
    const headers = [
      "Type",
      "Place Of Supply",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    const rateTotals = new Map<number, { taxable: number; gst: number }>();

    // Sales to customers without a GSTIN (B2B ones are in the b2b export).
    for (const sale of sales ?? []) {
      if (saleGstin(sale)) continue;
      const items = (sale.sale_items as unknown as SaleItemRow[]) ?? [];
      for (const { item, taxable, gst } of computeAdjustedSaleLines(sale, items)) {
        const gstRate = item.gst_percent || 0;
        const curr = rateTotals.get(gstRate) || { taxable: 0, gst: 0 };
        rateTotals.set(gstRate, { taxable: curr.taxable + taxable, gst: curr.gst + gst });
      }
    }

    // B2CS credit notes net straight into these same rate totals (see
    // fetchReturnLines above) — they never get their own CDNUR table.
    const returnLines = await fetchReturnLines(supabase, storeId, startDate, endDate);
    for (const r of returnLines) {
      if (r.b2b) continue;
      const curr = rateTotals.get(r.gstPercent) || { taxable: 0, gst: 0 };
      rateTotals.set(r.gstPercent, { taxable: curr.taxable - r.taxable, gst: curr.gst - r.gst });
    }

    for (const [rate, val] of rateTotals.entries()) {
      const halfGst = val.gst / 2;
      rows.push([
        "OE",
        stateCode,
        "",
        rate,
        val.taxable.toFixed(2),
        halfGst.toFixed(2),
        halfGst.toFixed(2),
        "0.00"
      ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  } else if (exportType === "hsn") {
    const headers = [
      "HSN",
      "Description",
      "UQC",
      "Total Quantity",
      "Total Value",
      "Taxable Value",
      "Integrated Tax Amount",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    type HsnSummary = {
      hsn: string;
      desc: string;
      uqc: string;
      qty: number;
      totalVal: number;
      taxableVal: number;
      gstVal: number;
      igstVal: number;
    };

    const hsnMap = new Map<string, HsnSummary>();
    const toUqc = (unitLabel: string | null | undefined) => {
      const unit = unitLabel?.toUpperCase() || "NOS";
      return unit.includes("STRIP") ? "STR-STRIPS" : unit.includes("TAB") ? "TAB-TABLETS" : unit.includes("BOT") ? "BOT-BOTTLES" : "NOS-NUMBERS";
    };

    for (const sale of sales ?? []) {
      const items = (sale.sale_items as unknown as SaleItemRow[]) ?? [];
      const inter = isInterstate(sale);
      for (const { item, taxable, gst } of computeAdjustedSaleLines(sale, items)) {
        const hsn = item.medicines?.hsn_code?.trim() || "3004";
        const desc = item.medicines?.name || "Medicines";

        const key = `${hsn}-${desc}`;
        const existing = hsnMap.get(key) || {
          hsn,
          desc,
          uqc: toUqc(item.medicines?.unit_label),
          qty: 0,
          totalVal: 0,
          taxableVal: 0,
          gstVal: 0,
          igstVal: 0,
        };

        hsnMap.set(key, {
          ...existing,
          qty: existing.qty + item.quantity + (item.free_quantity || 0),
          totalVal: existing.totalVal + taxable + gst,
          taxableVal: existing.taxableVal + taxable,
          gstVal: existing.gstVal + (inter ? 0 : gst),
          igstVal: existing.igstVal + (inter ? gst : 0),
        });
      }
    }

    // Net returned goods out of the same HSN-wise totals (see the b2c branch
    // above for why this doesn't get its own CDNUR-style table).
    const returnLinesForHsn = await fetchReturnLines(supabase, storeId, startDate, endDate);
    for (const r of returnLinesForHsn) {
      const key = `${r.hsn}-${r.desc}`;
      const existing = hsnMap.get(key) || {
        hsn: r.hsn,
        desc: r.desc,
        uqc: toUqc(r.unitLabel),
        qty: 0,
        totalVal: 0,
        taxableVal: 0,
        gstVal: 0,
        igstVal: 0,
      };
      hsnMap.set(key, {
        ...existing,
        qty: existing.qty - r.quantity,
        totalVal: existing.totalVal - (r.taxable + r.gst),
        taxableVal: existing.taxableVal - r.taxable,
        gstVal: existing.gstVal - (r.interstate ? 0 : r.gst),
        igstVal: existing.igstVal - (r.interstate ? r.gst : 0),
      });
    }

    for (const val of hsnMap.values()) {
      const halfGst = val.gstVal / 2;
      rows.push([
        val.hsn,
        val.desc,
        val.uqc,
        val.qty,
        val.totalVal.toFixed(2),
        val.taxableVal.toFixed(2),
        val.igstVal.toFixed(2),
        halfGst.toFixed(2),
        halfGst.toFixed(2),
        "0.00"
      ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  } else if (exportType === "gstr3b") {
    const headers = [
      "Nature of Supplies",
      "Total Taxable Value",
      "Integrated Tax Amount",
      "Central Tax Amount",
      "State/UT Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    let taxableSuppliesValue = 0;
    let taxableCgst = 0;
    let taxableSgst = 0;
    let taxableIgst = 0;
    let nilSuppliesValue = 0;

    for (const sale of sales ?? []) {
      const items = (sale.sale_items as unknown as SaleItemRow[]) ?? [];
      const inter = isInterstate(sale);
      for (const { item, taxable, gst } of computeAdjustedSaleLines(sale, items)) {
        const gstRate = item.gst_percent || 0;
        if (gstRate === 0) {
          nilSuppliesValue += taxable;
        } else if (inter) {
          taxableSuppliesValue += taxable;
          taxableIgst += gst;
        } else {
          taxableSuppliesValue += taxable;
          taxableCgst += gst / 2;
          taxableSgst += gst / 2;
        }
      }
    }

    const returnLinesForGstr3b = await fetchReturnLines(supabase, storeId, startDate, endDate);
    for (const r of returnLinesForGstr3b) {
      if (r.gstPercent === 0) {
        nilSuppliesValue -= r.taxable;
      } else if (r.interstate) {
        taxableSuppliesValue -= r.taxable;
        taxableIgst -= r.gst;
      } else {
        taxableSuppliesValue -= r.taxable;
        taxableCgst -= r.gst / 2;
        taxableSgst -= r.gst / 2;
      }
    }

    rows.push([
      "(a) Outward taxable supplies (other than zero rated, nil rated and exempted)",
      taxableSuppliesValue.toFixed(2),
      taxableIgst.toFixed(2),
      taxableCgst.toFixed(2),
      taxableSgst.toFixed(2),
      "0.00"
    ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));

    rows.push([
      "(c) Other outward supplies (Nil rated, exempted)",
      nilSuppliesValue.toFixed(2),
      "0.00",
      "0.00",
      "0.00",
      "0.00"
    ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
  } else if (exportType === "docissue") {
    // A summary count, not the government's exact Table 13 "from serial /
    // to serial" per-document-series format — RxSync's own invoice numbers
    // reset daily (INV-YYYYMMDD-NNNN, see brain.md) rather than running as
    // one continuous series for the whole filing period, so a literal
    // from/to serial range wouldn't reflect reality. This gives a CA the
    // real counts to enter (or reconcile) manually instead.
    const headers = ["Document Type", "Total Issued", "Cancelled", "Net Issued"];
    rows.push(headers.map(h => `"${h}"`).join(","));

    let allSalesQuery = supabase
      .from("sales")
      .select("id, status")
      .gte("sale_date", startDate.toISOString())
      .lte("sale_date", endDate.toISOString());
    if (storeId) allSalesQuery = allSalesQuery.eq("store_id", storeId);
    const { data: allSales } = await allSalesQuery;

    const totalInvoices = allSales?.length ?? 0;
    const cancelledInvoices = (allSales ?? []).filter((s) => s.status === "cancelled").length;

    let returnsCountQuery = supabase
      .from("sale_returns")
      .select("id", { count: "exact", head: true })
      .gte("return_date", startDate.toISOString())
      .lte("return_date", endDate.toISOString());
    if (storeId) returnsCountQuery = returnsCountQuery.eq("store_id", storeId);
    const { count: creditNotesIssued } = await returnsCountQuery;

    rows.push(["Invoices for outward supply", totalInvoices, cancelledInvoices, totalInvoices - cancelledInvoices].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    rows.push(["Credit Notes", creditNotesIssued ?? 0, 0, creditNotesIssued ?? 0].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
  }

  return rows.join("\n");
}

export async function getGSTR1JsonExport(period: FilingPeriod) {
  await requireGstExporter();
  const supabase = await createClient();
  const { startDate, endDate, fp } = resolveFilingPeriod(period);

  const { data: userRes } = await supabase.auth.getUser();
  const { data: userProfile } = userRes?.user
    ? await supabase.from("profiles").select("store_id").eq("id", userRes.user.id).single()
    : { data: null };
  const storeId = userProfile?.store_id ?? null;

  let salesQuery = supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total,
      payment_mode,
      status,
      customers (
        name,
        phone,
        address,
        gst_number
      ),
      sale_items (
        id,
        quantity,
        free_quantity,
        unit_price,
        line_total,
        discount_percent,
        gst_percent,
        medicines (
          id,
          name,
          hsn_code,
          unit_label
        )
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .lte("sale_date", endDate.toISOString())
    .order("sale_date", { ascending: false });
  if (storeId) salesQuery = salesQuery.eq("store_id", storeId);

  const { data: sales, error } = await salesQuery;

  if (error) {
    console.error("Failed to fetch sales for GSTR-1 JSON export:", error);
    throw new Error(`Failed to fetch sales for GSTR-1 JSON export: ${error.message || "Query error"}`);
  }

  const { data: store } = storeId
    ? await supabase.from("stores").select("gstin, address").eq("id", storeId).maybeSingle()
    : { data: null };

  const storeGstin = store?.gstin || "27BJKPD6080K1ZX";
  const storePos = storeGstin.length >= 2 && !isNaN(Number(storeGstin.slice(0, 2)))
    ? storeGstin.slice(0, 2)
    : "27";

  // b2b/hsn_b2b stay permanently empty — customers has no gstin column (only
  // stores does) and no UI anywhere captures one, so there's no reliable way
  // to identify a B2B sale yet (a previous version of this function guessed
  // via a regex match against the customer's free-text address field, which
  // no part of the app ever populates with a GSTIN — it always missed).
  // Every sale is filed as B2C below. Add a real customers.gstin column (+ a
  // form field to capture it) before this can report anything under b2b.
  const b2bList: unknown[] = [];
  const hsnB2bMap = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number }>();
  const b2csMap = new Map<string, { sply_ty: string; rt: number; pos: string; txval: number; camt: number; samt: number; iamt: number }>();
  const hsnB2cMap = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number }>();

  for (const sale of sales ?? []) {
    // Every sale reports as intrastate against the store's own state — with
    // no captured customer GSTIN/PIN there's no state-of-supply signal to
    // determine otherwise (see the b2b comment above).
    const targetPos = storePos;
    const sply_ty = "INTRA";
    const items = (sale.sale_items as unknown as SaleItemRow[]) ?? [];

    for (const { item, taxable, gst } of computeAdjustedSaleLines(sale, items)) {
      const gstRate = item.gst_percent || 0;
      const txval = Math.round(taxable * 100) / 100;
      const camt = Math.round((gst / 2) * 100) / 100;
      const samt = Math.round((gst / 2) * 100) / 100;

      const b2cKey = `${sply_ty}-${gstRate}-${targetPos}`;
      const curr = b2csMap.get(b2cKey) || { sply_ty, rt: gstRate, pos: targetPos, txval: 0, camt: 0, samt: 0, iamt: 0 };
      b2csMap.set(b2cKey, {
        ...curr,
        txval: Math.round((curr.txval + txval) * 100) / 100,
        camt: Math.round((curr.camt + camt) * 100) / 100,
        samt: Math.round((curr.samt + samt) * 100) / 100,
      });

      const hsn_sc = item.medicines?.hsn_code?.trim() || "3004";
      const hsnKey = `${hsn_sc}-${gstRate}`;
      const currHsn = hsnB2cMap.get(hsnKey) || {
        hsn_sc,
        desc: "",
        uqc: "OTH",
        qty: 0,
        rt: gstRate,
        txval: 0,
        iamt: 0,
        camt: 0,
        samt: 0,
      };
      hsnB2cMap.set(hsnKey, {
        ...currHsn,
        qty: currHsn.qty + item.quantity + (item.free_quantity || 0),
        txval: Math.round((currHsn.txval + txval) * 100) / 100,
        camt: Math.round((currHsn.camt + camt) * 100) / 100,
        samt: Math.round((currHsn.samt + samt) * 100) / 100,
      });
    }
  }

  // B2CS credit notes net straight into the same b2cs/hsn_b2c maps — see the
  // b2b comment above and computeReturnLineGst for why they never get their
  // own cdnur table (that's for large B2CL/export invoices only, not routine
  // small-value pharmacy returns).
  const returnLines = await fetchReturnLines(supabase, storeId, startDate, endDate);
  for (const r of returnLines) {
    const txval = Math.round(r.taxable * 100) / 100;
    const camt = Math.round((r.gst / 2) * 100) / 100;
    const samt = Math.round((r.gst / 2) * 100) / 100;

    const b2cKey = `INTRA-${r.gstPercent}-${storePos}`;
    const curr = b2csMap.get(b2cKey) || { sply_ty: "INTRA", rt: r.gstPercent, pos: storePos, txval: 0, camt: 0, samt: 0, iamt: 0 };
    b2csMap.set(b2cKey, {
      ...curr,
      txval: Math.round((curr.txval - txval) * 100) / 100,
      camt: Math.round((curr.camt - camt) * 100) / 100,
      samt: Math.round((curr.samt - samt) * 100) / 100,
    });

    const hsnKey = `${r.hsn}-${r.gstPercent}`;
    const currHsn = hsnB2cMap.get(hsnKey) || { hsn_sc: r.hsn, desc: "", uqc: "OTH", qty: 0, rt: r.gstPercent, txval: 0, iamt: 0, camt: 0, samt: 0 };
    hsnB2cMap.set(hsnKey, {
      ...currHsn,
      qty: currHsn.qty - r.quantity,
      txval: Math.round((currHsn.txval - txval) * 100) / 100,
      camt: Math.round((currHsn.camt - camt) * 100) / 100,
      samt: Math.round((currHsn.samt - samt) * 100) / 100,
    });
  }

  const b2csList = Array.from(b2csMap.values()).map((entry) => ({
    sply_ty: entry.sply_ty,
    rt: entry.rt,
    typ: "OE",
    pos: entry.pos,
    txval: entry.txval,
    ...(entry.sply_ty === "INTER" ? { iamt: entry.iamt } : { camt: entry.camt, samt: entry.samt }),
    csamt: 0,
  }));

  const hsn_b2b = Array.from(hsnB2bMap.values()).map((item, idx) => ({
    num: idx + 1,
    ...item,
    csamt: 0,
  }));

  const hsn_b2c = Array.from(hsnB2cMap.values()).map((item, idx) => ({
    num: idx + 1,
    ...item,
    csamt: 0,
  }));

  const payload = {
    version: "GST3.2.4",
    gstin: storeGstin,
    fp,
    b2b: b2bList,
    b2cs: b2csList,
    hsn: {
      hsn_b2b,
      hsn_b2c,
    },
  };

  return payload;
}
