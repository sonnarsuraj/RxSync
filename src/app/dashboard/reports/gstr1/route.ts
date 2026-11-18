import ExcelJS from "exceljs";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { Gstr1Error, loadGstr1 } from "@/lib/gstr1-data";
import {
  B2B_HEADER,
  B2CS_HEADER,
  CDNR_HEADER,
  DOCS_HEADER,
  GSTR3B_HEADER,
  HSN_HEADER,
  SUMMARY_HEADER,
  parseFilingPeriodKey,
  type Gstr1,
} from "@/lib/gstr1";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /dashboard/reports/gstr1?period=2026-11 (or 2026-Q3)
 * One .xlsx with every GSTR-1 table in the GST offline tool's sheet layout, plus Checks / Summary / GSTR-3B sheets.
 */
export async function GET(request: Request) {
  const period = parseFilingPeriodKey(new URL(request.url).searchParams.get("period"));
  if (!period) return new Response("Choose a month or quarter.", { status: 400 });

  let data: Awaited<ReturnType<typeof loadGstr1>>;
  try {
    data = await loadGstr1(period);
  } catch (err) {
    if (err instanceof Gstr1Error) return new Response(err.message, { status: err.status });
    throw err;
  }
  const { gstr1, storeName } = data;

  const body = await buildWorkbook(gstr1, storeName);
  const profile = await getCurrentProfile();
  await logAuditEvent({
    actorId: profile?.id ?? null,
    storeId: profile?.store_id ?? null,
    action: "gst.gstr1_exported",
    details: { period: gstr1.period.key, checks: gstr1.checks.length, errors: gstr1.checks.filter((c) => c.level === "error").length },
  });

  const safeStore = storeName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "store";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="GSTR1-${safeStore}-${gstr1.period.key}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

async function buildWorkbook(g: Gstr1, storeName: string): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "RxSync";
  wb.created = new Date();
  const errors = g.checks.filter((c) => c.level === "error");

  const readme = wb.addWorksheet("Read me");
  readme.columns = [{ width: 26 }, { width: 100 }];
  const lines: [string, string][] = [
    ["Store", storeName],
    ["GSTIN", g.storeGstin ?? "(not set)"],
    ["Tax period", `${g.period.label} (return period ${g.period.fp})`],
    ["Created", new Date().toISOString()],
    ["Status", errors.length ? `${errors.length} problem(s) to fix first: see the "Checks" sheet.` : g.checks.length ? "Ready, with warnings: see the \"Checks\" sheet." : "No problems found."],
    ["", ""],
    ["How to file", "1. Open the GST Offline Tool (gst.gov.in > Downloads > Offline Tools > Returns Offline Tool) and its GSTR-1 Excel template."],
    ["", "2. Copy each sheet below (b2b, b2cs, cdnr, hsn(b2b), hsn(b2c), docs) into the template's sheet of the same name, row 5 onwards, values only. The columns are in the template's order."],
    ["", "3. In the tool: Import Files > Excel, then View Summary, then Generate File, and upload the JSON on the portal."],
    ["", "The tool calculates tax itself from Rate and Place Of Supply. Compare its summary with the \"Summary\" sheet here; they should match to the rupee."],
    ["", ""],
    ["Good to know", "Amounts come from each bill exactly as saved (the printed invoice). Cancelled bills are left out of every table and counted in docs."],
    ["", "Credit notes to registered customers are in cdnr. Credit notes to walk-in customers reduce b2cs at the same rate, as the GST rules allow."],
    ["", "UQC is NOS-NUMBERS on every HSN row; quantities are the units sold, free units included."],
    ["", "This file helps you prepare the return. Your accountant remains responsible for what is filed."],
  ];
  for (const l of lines) readme.addRow(l);
  readme.getColumn(1).font = { bold: true };

  const checks = wb.addWorksheet("Checks");
  checks.columns = [{ header: "Level", width: 10 }, { header: "Problem", width: 110 }, { header: "Bills / medicines", width: 60 }];
  checks.getRow(1).font = { bold: true };
  if (g.checks.length === 0) checks.addRow(["ok", "No problems found.", ""]);
  for (const c of g.checks) {
    const row = checks.addRow([c.level.toUpperCase(), c.message, (c.refs ?? []).slice(0, 200).join(", ")]);
    row.alignment = { wrapText: true, vertical: "top" };
    row.getCell(1).font = { bold: true, color: { argb: c.level === "error" ? "FFB91C1C" : "FFB45309" } };
  }

  const sheet = (name: string, header: string[], rows: (string | number)[][], numericCols: number[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(header).font = { bold: true };
    for (const r of rows) ws.addRow(r.map((cell, i) => (numericCols.includes(i) && cell !== "" ? Number(cell) : cell)));
    header.forEach((h, i) => (ws.getColumn(i + 1).width = Math.max(12, Math.min(34, h.length + 4))));
    // Identifiers stay text: HSN "0401", invoice numbers, GSTINs.
    for (const i of numericCols) ws.getColumn(i + 1).numFmt = "0.00";
  };
  sheet("b2b", B2B_HEADER, g.b2b, [4, 10, 11, 12]);
  sheet("b2cs", B2CS_HEADER, g.b2cs, [3, 4, 5]);
  sheet("cdnr", CDNR_HEADER, g.cdnr, [8, 10, 11, 12]);
  sheet("hsn(b2b)", HSN_HEADER, g.hsnB2b, [3, 4, 5, 6, 7, 8, 9, 10]);
  sheet("hsn(b2c)", HSN_HEADER, g.hsnB2c, [3, 4, 5, 6, 7, 8, 9, 10]);
  sheet("docs", DOCS_HEADER, g.docs, [3, 4]);
  sheet("Summary", SUMMARY_HEADER, g.summary, [2, 3, 4, 5, 6]);
  sheet("GSTR-3B", GSTR3B_HEADER, g.gstr3b, [1, 2, 3, 4, 5]);
  // Rate and quantity are not money.
  for (const [name, cols] of [["b2b", [10]], ["b2cs", [3]], ["cdnr", [10]], ["hsn(b2b)", [3, 5]], ["hsn(b2c)", [3, 5]], ["docs", [3, 4]]] as const) {
    for (const c of cols) wb.getWorksheet(name)!.getColumn(c + 1).numFmt = "General";
  }

  return wb.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}
