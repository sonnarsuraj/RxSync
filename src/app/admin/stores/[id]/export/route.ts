import type { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";

// Full data export of one store as a single .xlsx (one sheet per table) —
// the owner's copy of their data before closure, or on request (data-
// portability right under India's DPDP Act). Platform admin only; reads
// with the service-role client, so this route is the only gate.
const TABLES: { sheet: string; table: string; via?: "sales" | "purchases" | "sale_returns" | "purchase_returns" }[] = [
  { sheet: "Medicines", table: "medicines" },
  { sheet: "Batches", table: "medicine_batches" },
  { sheet: "Customers", table: "customers" },
  { sheet: "Udhaar ledger", table: "customer_credit_transactions" },
  { sheet: "Suppliers", table: "suppliers" },
  { sheet: "Supplier ledger", table: "supplier_payable_transactions" },
  { sheet: "Sales", table: "sales" },
  { sheet: "Sale items", table: "sale_items", via: "sales" },
  { sheet: "Sale returns", table: "sale_returns" },
  { sheet: "Sale return items", table: "sale_return_items", via: "sale_returns" },
  { sheet: "Purchases", table: "purchases" },
  { sheet: "Purchase items", table: "purchase_items", via: "purchases" },
  { sheet: "Purchase returns", table: "purchase_returns" },
  { sheet: "Purchase return items", table: "purchase_return_items", via: "purchase_returns" },
  { sheet: "Stock adjustments", table: "stock_adjustments" },
  { sheet: "Expenses", table: "expenses" },
];

const PARENT_KEY: Record<string, string> = {
  sales: "sale_id",
  purchases: "purchase_id",
  sale_returns: "sale_return_id",
  purchase_returns: "purchase_return_id",
};

const PAGE = 1000;

async function fetchAll(
  admin: ReturnType<typeof createAdminClient>,
  table: string,
  column: string,
  values: (string | number)[],
) {
  const rows: Record<string, unknown>[] = [];
  // Child tables are fetched by parent id in chunks (URL length), parents by store_id.
  const chunks = column === "store_id" ? [values] : Array.from({ length: Math.ceil(values.length / 200) }, (_, i) => values.slice(i * 200, i * 200 + 200));
  for (const chunk of chunks) {
    if (chunk.length === 0) continue;
    for (let from = 0; ; from += PAGE) {
      // Stable order is required for range() paging — without it Postgres may
      // return rows in a different order per page (duplicates / gaps).
      const { data, error } = await admin.from(table).select("*").in(column, chunk).order("id").range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      if (!data || data.length < PAGE) break;
    }
  }
  return rows;
}

function addSheet(wb: ExcelJS.Workbook, name: string, rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  if (rows.length === 0) {
    ws.addRow(["(no rows)"]);
    return;
  }
  const columns = Object.keys(rows[0]);
  ws.columns = columns.map((key) => ({ header: key, key, width: Math.min(40, Math.max(10, key.length + 2)) }));
  ws.getRow(1).font = { bold: true };
  for (const row of rows) {
    ws.addRow(
      Object.fromEntries(
        columns.map((c) => {
          const raw = row[c];
          const v = raw !== null && typeof raw === "object" ? JSON.stringify(raw) : raw;
          // Excel caps a cell at 32,767 characters; uploaded logo / signature /
          // QR images (data URLs) are far longer and would break the file.
          if (typeof v === "string" && v.length > 32_000) {
            return [c, v.startsWith("data:image/") ? `(image, ${Math.round(v.length / 1024)} KB, not included)` : `${v.slice(0, 32_000)}…`];
          }
          return [c, v];
        }),
      ),
    );
  }
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/admin/stores/[id]/export">) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const { id } = await ctx.params;
  const storeId = Number(id);
  if (!Number.isInteger(storeId)) return new Response("Bad store id", { status: 400 });

  const admin = createAdminClient();
  const { data: store } = await admin.from("stores").select("*").eq("id", storeId).maybeSingle();
  if (!store) return new Response("Store not found", { status: 404 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "RxSync";
  wb.created = new Date();
  addSheet(wb, "Store", [store as Record<string, unknown>]);

  const parentIds: Record<string, (string | number)[]> = {};
  try {
    for (const t of TABLES) {
      const rows = t.via
        ? await fetchAll(admin, t.table, PARENT_KEY[t.via], parentIds[t.via] ?? [])
        : await fetchAll(admin, t.table, "store_id", [storeId]);
      if (PARENT_KEY[t.table]) parentIds[t.table] = rows.map((r) => r.id as number);
      addSheet(wb, t.sheet, rows);
    }
  } catch (error) {
    return new Response(`Export failed: ${(error as Error).message}`, { status: 500 });
  }

  const buffer = await wb.xlsx.writeBuffer();

  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "admin.store_data_exported",
    targetId: String(storeId),
  });

  const safeName = String(store.name).replace(/[^\w-]+/g, "_").slice(0, 40);
  return new Response(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rxsync-${safeName}-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
