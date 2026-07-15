"use server";

import { createClient } from "@/lib/supabase/server";

export async function getDetailedSalesCSV(days: number) {
  const supabase = await createClient();
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (days - 1));
  startDate.setHours(0, 0, 0, 0);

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
      total,
      payment_mode,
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
    "Sale Grand Total",
    "Payment Mode"
  ];
  
  const rows: string[] = [];
  rows.push(headers.map(h => `"${h}"`).join(","));

  for (const sale of sales ?? []) {
    const customerName = sale.customers ? (sale.customers as any).name : "Walk-in";
    const date = new Date(sale.sale_date).toLocaleString("en-IN");
    
    // Check if sale has items
    const items = sale.sale_items as any[];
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
          sale.total,
          sale.payment_mode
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
        sale.total,
        sale.payment_mode
      ];
      rows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  }

  return rows.join("\n");
}
