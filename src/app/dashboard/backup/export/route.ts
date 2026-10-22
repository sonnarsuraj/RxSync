import { Writable } from "node:stream";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { logAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_ROWS = 100_000;
const MONTHS_BACK = 12;

type Col = { header: string; key: string; width?: number };
type Row = Record<string, unknown>;

/** Reads a table page by page. `build` returns the query for one page. */
async function read(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const res = await fetchAllRows<Row>(
    async (a, b) => {
      const r = await build(a, b);
      return { data: r.data as Row[] | null, error: r.error };
    },
    { maxRows: MAX_ROWS },
  );
  return { rows: res.data, truncated: res.data.length >= MAX_ROWS, error: res.error };
}

export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return new Response("Unauthorized", { status: 401 });
  if (profile.role !== "owner") return new Response("Forbidden", { status: 403 });
  const storeId = profile.store_id;
  const canCost = canViewPurchaseCost(profile.role);
  const supabase = await createClient();

  // One export per minute per store: it reads up to 100k rows per table.
  const { data: recent } = await supabase
    .from("audit_logs")
    .select("id")
    .eq("store_id", storeId)
    .eq("action", "backup.export")
    .gte("created_at", new Date(Date.now() - 60_000).toISOString())
    .limit(1);
  if (recent && recent.length > 0) return new Response("Please wait a minute before exporting again.", { status: 429 });

  const since = new Date();
  since.setMonth(since.getMonth() - MONTHS_BACK);
  const sinceIso = since.toISOString();

  const [meds, batches, customers, suppliers, sales, items, expenses] = await Promise.all([
    read((a, b) => supabase.from("medicines").select("*").eq("store_id", storeId).order("id").range(a, b)),
    read((a, b) =>
      supabase
        .from("v_medicine_batches")
        .select(canCost ? "id, medicine_id, batch_no, expiry_date, quantity_on_hand, received_at, purchase_price" : "id, medicine_id, batch_no, expiry_date, quantity_on_hand, received_at")
        .eq("store_id", storeId)
        .order("id")
        .range(a, b),
    ),
    read((a, b) => supabase.from("customers").select("id, name, phone, address, credit_balance, created_at").eq("store_id", storeId).order("id").range(a, b)),
    read((a, b) => supabase.from("suppliers").select("*").eq("store_id", storeId).order("id").range(a, b)),
    read((a, b) =>
      supabase
        .from("sales")
        .select("id, sale_number, sale_date, status, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, round_off, total, payment_mode, cash_portion, amount_paid, edit_count, customers(name, phone)")
        .eq("store_id", storeId)
        .gte("sale_date", sinceIso)
        .order("id")
        .range(a, b),
    ),
    read((a, b) =>
      supabase
        .from("sale_items")
        .select("id, sale_id, quantity, unit_price, gst_percent, line_total, medicines(name), medicine_batches(batch_no), sales!inner(sale_number, sale_date)")
        .eq("sales.store_id", storeId)
        .gte("sales.sale_date", sinceIso)
        .order("id")
        .range(a, b),
    ),
    read((a, b) => supabase.from("expenses").select("id, expense_date, category, title, amount, payment_mode, note").eq("store_id", storeId).gte("expense_date", sinceIso).order("id").range(a, b)),
  ]);

  const failed = [meds, batches, customers, suppliers, sales, items, expenses].find((r) => r.error);
  if (failed) console.error("backup export read failed:", failed.error);
  if (failed) return new Response("Could not read your data. Please try again.", { status: 500 });

  const chunks: Buffer[] = [];
  const sink = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: sink, useStyles: true });

  function sheet(name: string, columns: Col[], rows: Row[], map: (r: Row) => Row) {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };
    for (const r of rows) ws.addRow(map(r)).commit();
    ws.commit();
  }
  const medName = new Map(meds.rows.map((m) => [Number(m.id), String(m.name)]));
  const nested = (v: unknown, key: string): unknown => (v && typeof v === "object" ? (v as Row)[key] : undefined);
  const day = (v: unknown) => (v ? String(v).slice(0, 10) : "");

  const about = wb.addWorksheet("About");
  about.columns = [
    { header: "Item", key: "k", width: 28 },
    { header: "Value", key: "v", width: 70 },
  ];
  const todayStr = new Date().toISOString().slice(0, 10);
  const counts: [string, { rows: Row[]; truncated: boolean }][] = [
    ["Medicines", meds],
    ["Batches", batches],
    ["Customers", customers],
    ["Suppliers", suppliers],
    ["Sales (last 12 months)", sales],
    ["Sale items (last 12 months)", items],
    ["Expenses (last 12 months)", expenses],
  ];
  const aboutRows: [string, string][] = [
    ["Store", profile.store?.name ?? String(storeId)],
    ["Backup created", new Date().toISOString()],
    ["Created by", profile.full_name],
    ["Batch purchase prices included", canCost ? "Yes" : "No"],
    ...counts.map(([n, r]): [string, string] => [`Rows: ${n}`, `${r.rows.length}${r.truncated ? ` (CUT OFF at the ${MAX_ROWS.toLocaleString("en-IN")}-row limit)` : ""}`]),
    ["Note", "Bills, items and expenses cover the last 12 months only. This file contains customer data; keep it safe."],
  ];
  for (const [k, v] of aboutRows) about.addRow({ k, v }).commit();
  about.commit();

  const medCols: Col[] = [
    { header: "ID", key: "id", width: 8 },
    { header: "Name", key: "name", width: 32 },
    { header: "Generic name", key: "generic_name", width: 24 },
    { header: "Company", key: "company", width: 22 },
    { header: "Category", key: "category", width: 16 },
    { header: "HSN", key: "hsn_code", width: 10 },
    { header: "GST %", key: "gst_percent", width: 8 },
    { header: "Pack size", key: "pack_size", width: 10 },
    { header: "Unit", key: "unit_label", width: 10 },
    { header: "Selling price", key: "selling_price", width: 13 },
    { header: "Barcode", key: "barcode", width: 16 },
    { header: "Reorder level", key: "reorder_level", width: 13 },
    { header: "Rx required", key: "rx", width: 11 },
    { header: "Schedule", key: "drug_schedule", width: 10 },
    { header: "Active", key: "active", width: 8 },
  ];
  sheet("Medicines", medCols, meds.rows, (r) => ({ ...r, rx: r.prescription_required ? "Yes" : "No", active: r.is_active ? "Yes" : "No" }));

  const batchCols: Col[] = [
    { header: "ID", key: "id", width: 8 },
    { header: "Medicine", key: "medicine", width: 32 },
    { header: "Batch no", key: "batch_no", width: 16 },
    { header: "Expiry", key: "expiry", width: 12 },
    { header: "Quantity on hand", key: "quantity_on_hand", width: 16 },
    ...(canCost ? [{ header: "Purchase price", key: "purchase_price", width: 14 }] : []),
    { header: "Received", key: "received", width: 12 },
  ];
  sheet("Batches", batchCols, batches.rows, (r) => ({ ...r, medicine: medName.get(Number(r.medicine_id)) ?? "", expiry: day(r.expiry_date), received: day(r.received_at) }));

  sheet(
    "Customers",
    [
      { header: "ID", key: "id", width: 8 },
      { header: "Name", key: "name", width: 28 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "Address", key: "address", width: 34 },
      { header: "Balance (udhaar)", key: "credit_balance", width: 16 },
      { header: "Added", key: "added", width: 12 },
    ],
    customers.rows,
    (r) => ({ ...r, added: day(r.created_at) }),
  );

  sheet(
    "Suppliers",
    [
      { header: "ID", key: "id", width: 8 },
      { header: "Name", key: "name", width: 28 },
      { header: "Contact person", key: "contact_person", width: 22 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "GST no", key: "gst_no", width: 18 },
      { header: "Address", key: "address", width: 34 },
    ],
    suppliers.rows,
    (r) => r,
  );

  sheet(
    "Sales",
    [
      { header: "Bill no", key: "sale_number", width: 16 },
      { header: "Date", key: "date", width: 12 },
      { header: "Status", key: "status", width: 11 },
      { header: "Customer", key: "customer", width: 24 },
      { header: "Phone", key: "phone", width: 14 },
      { header: "Subtotal", key: "subtotal", width: 12 },
      { header: "Discount", key: "discount_amount", width: 11 },
      { header: "CGST", key: "cgst_amount", width: 10 },
      { header: "SGST", key: "sgst_amount", width: 10 },
      { header: "IGST", key: "igst_amount", width: 10 },
      { header: "Round off", key: "round_off", width: 10 },
      { header: "Total", key: "total", width: 12 },
      { header: "Payment mode", key: "payment_mode", width: 13 },
      { header: "Cash part (split)", key: "cash_portion", width: 16 },
      { header: "Amount paid", key: "amount_paid", width: 12 },
      { header: "Times edited", key: "edit_count", width: 12 },
    ],
    sales.rows,
    (r) => ({ ...r, date: day(r.sale_date), customer: nested(r.customers, "name"), phone: nested(r.customers, "phone") }),
  );

  sheet(
    "Sale items",
    [
      { header: "Bill no", key: "bill", width: 16 },
      { header: "Date", key: "date", width: 12 },
      { header: "Medicine", key: "medicine", width: 32 },
      { header: "Batch", key: "batch", width: 14 },
      { header: "Quantity", key: "quantity", width: 10 },
      { header: "Unit price", key: "unit_price", width: 11 },
      { header: "GST %", key: "gst_percent", width: 8 },
      { header: "Line total", key: "line_total", width: 12 },
    ],
    items.rows,
    (r) => ({
      ...r,
      bill: nested(r.sales, "sale_number"),
      date: day(nested(r.sales, "sale_date")),
      medicine: nested(r.medicines, "name"),
      batch: nested(r.medicine_batches, "batch_no"),
    }),
  );

  sheet(
    "Expenses",
    [
      { header: "Date", key: "date", width: 12 },
      { header: "Category", key: "category", width: 18 },
      { header: "Title", key: "title", width: 30 },
      { header: "Amount", key: "amount", width: 12 },
      { header: "Payment mode", key: "payment_mode", width: 13 },
      { header: "Note", key: "note", width: 34 },
    ],
    expenses.rows,
    (r) => ({ ...r, date: day(r.expense_date) }),
  );

  await wb.commit();
  const body = Buffer.concat(chunks);

  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "backup.export",
    details: { bytes: body.length, rows: Object.fromEntries(counts.map(([n, r]) => [n, r.rows.length])) },
  });

  const slug = (profile.store?.name ?? `store-${storeId}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || `store-${storeId}`;
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rxsync-backup-${slug}-${todayStr}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
