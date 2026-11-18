"use server";

import { createClient } from "@/lib/supabase/server";
import { type GstLineItem } from "@/lib/gst-calculations";
import { Gstr1Error, loadGstr1 } from "@/lib/gstr1-data";
import { B2B_HEADER, B2CS_HEADER, CDNR_HEADER, DOCS_HEADER, GSTR3B_HEADER, HSN_HEADER, toQuotedCsv, type FilingPeriod } from "@/lib/gstr1";
import { getStartOfTodayIST } from "@/lib/date-utils";

/** One joined `sale_items` row as the report queries select it (PostgREST types the join loosely, so the shape is stated here). */
type SaleItemRow = GstLineItem & { medicines?: { name?: string; hsn_code?: string | null; unit_label?: string } | null; line_total?: number | null; free_quantity?: number | null };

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

// GSTR-1 / 3B exports. All maths lives in lib/gstr1.ts (one tested engine, header-based so it matches the
// registers); loading in lib/gstr1-data.ts (IST periods, paged reads, own store only). This file only picks a table.
export type GstrExportType = "b2b" | "b2c" | "cdnr" | "hsn" | "hsnb2b" | "gstr3b" | "docissue" | "checks";

export async function getGSTRReportCSV(exportType: GstrExportType, period: FilingPeriod): Promise<string> {
  let g: Awaited<ReturnType<typeof loadGstr1>>["gstr1"];
  try {
    g = (await loadGstr1(period)).gstr1;
  } catch (err) {
    // Production hides a thrown server-action message, so the reason is returned as the table itself.
    if (err instanceof Gstr1Error) return toQuotedCsv(["Problem"], [[err.message]]);
    throw err;
  }
  switch (exportType) {
    case "b2b":
      return toQuotedCsv(B2B_HEADER, g.b2b);
    case "b2c":
      return toQuotedCsv(B2CS_HEADER, g.b2cs);
    case "cdnr":
      return toQuotedCsv(CDNR_HEADER, g.cdnr);
    case "hsn":
      return toQuotedCsv(HSN_HEADER, g.hsnB2c);
    case "hsnb2b":
      return toQuotedCsv(HSN_HEADER, g.hsnB2b);
    case "gstr3b":
      return toQuotedCsv(GSTR3B_HEADER, g.gstr3b);
    case "docissue":
      return toQuotedCsv(DOCS_HEADER, g.docs);
    case "checks":
      return toQuotedCsv(
        ["Level", "Problem", "Bills / medicines"],
        g.checks.length ? g.checks.map((c) => [c.level, c.message, (c.refs ?? []).slice(0, 50).join(", ")]) : [["ok", "No problems found.", ""]],
      );
  }
}
