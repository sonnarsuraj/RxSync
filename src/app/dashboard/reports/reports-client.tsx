"use client";

import { useState, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, TrendingUp, AlertTriangle, Clock, FileText, Printer, LayoutGrid, RotateCcw, PackageMinus, Building2, ClipboardList, ShieldCheck, Search, Eye, Copy, FileCode, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { MetricCard } from "@/components/metric-card";
import { SalesTrendChart } from "@/components/sales-trend-chart";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import { CompanyMultiSelect } from "./company-multi-select";
import { UndoAdjustmentButton } from "./undo-adjustment-button";
import { generateElementPdfBlob } from "@/lib/stock-statement-pdf";
import { getDetailedSalesCSV, getGSTRReportCSV, type GstrExportType } from "@/lib/actions/reports";
import type { FilingPeriod } from "@/lib/gstr1";
import { toast } from "sonner";
import Link from "next/link";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";

type SalesData = {
  date: string;
  label: string;
  total: number;
  orderCount?: number;
  cashTotal?: number;
  upiTotal?: number;
  cardTotal?: number;
  creditTotal?: number;
}[];
type LowStockData = {
  medicine_id: number;
  name: string;
  unit_label: string;
  reorder_level: number;
  total_quantity_on_hand: number;
  lastSupplierId: number | null;
  lastSupplierName: string | null;
  unitsPerWeek: number | null;
  daysOfStockLeft: number | null;
}[];
type ExpiringData = { batch_id: number; medicine_name: string; batch_no: string; expiry_date: string; quantity_on_hand: number; days_to_expiry: number; costAtRisk?: number | null }[];
type BreakdownRow = { name: string; quantity: number; freeQuantity: number; revenue: number };
type StockistRow = { name: string; count: number; total: number };
type ReturnRow = { id: number; returnNumber: string; returnDate: string; amount: number; reason: string | null; reference: string; targetId: number | null };
type StockIssueRow = { id: number; medicineName: string; quantityDelta: number; reason: string; note: string | null; createdAt: string; isUndo: boolean; isUndone: boolean; canUndo: boolean };
type StockStatementRow = {
  name: string;
  company: string;
  openingQty: number;
  openingValue: number;
  receiptQty: number;
  receiptValue: number;
  issueQty: number;
  issueFreeQty: number;
  issueValue: number;
  closingQty: number;
  closingValue: number;
  dumpQty: number;
};
type CompanyDetailRow = {
  company: string;
  totalQuantity: number;
  totalFreeQuantity: number;
  totalRevenue: number;
  products: { name: string; quantity: number; freeQuantity: number; revenue: number }[];
};
type ScheduleHRecord = {
  id: number;
  saleId: number;
  saleNumber: string;
  saleDate: string;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  medicineName: string;
  genericName: string | null;
  company: string | null;
  isPrescriptionRequired: boolean;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  lineTotal: number;
  prescriptionNote: string | null;
  prescriptionImagePath: string | null;
};
type StoreInfo = {
  id: number;
  name: string;
  gstin: string | null;
  address: string | null;
  phone: string | null;
};

function downloadRows(filename: string, headers: string[], rows: (string | number)[][]) {
  // Spreadsheet formula injection: a customer/medicine name typed as "=HYPERLINK(...)" would run when the owner opens
  // the CSV in Excel. A leading ' makes it plain text. Real numbers (even negative) are left alone.
  const safe = (cell: string | number) => {
    if (typeof cell === "number") return String(cell);
    return /^[=+\-@\t\r]/.test(cell) && Number.isNaN(Number(cell)) ? `'${cell}` : cell;
  };
  const lines = [headers, ...rows].map((row) =>
    row.map((cell) => `"${safe(cell).replace(/"/g, '""')}"`).join(","),
  );
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Everything written into the print window comes from user-typed data (customer, medicine, doctor, store). It is
// written into a same-origin window, so unescaped it would run as script in the owner's session.
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function printScheduleHRegister(records: ScheduleHRecord[], storeInfo: StoreInfo | null, periodLabel: string) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    toast.error("Please allow popups to print the Schedule H Register");
    return;
  }
  const rowsHtml = records
    .map((r, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${escapeHtml(formatDate(r.saleDate))}</td>
        <td><strong>${escapeHtml(r.saleNumber)}</strong></td>
        <td>${escapeHtml(r.customerName)}${r.customerPhone ? `<br/><span style="font-size:10px;color:#555;">Ph: ${escapeHtml(r.customerPhone)}</span>` : ""}</td>
        <td>${escapeHtml(r.prescriptionNote || "RMP Prescribed")}</td>
        <td><strong>${escapeHtml(r.medicineName)}</strong>${r.genericName ? `<br/><span style="font-size:10px;color:#555;">(${escapeHtml(r.genericName)})</span>` : ""}</td>
        <td>${escapeHtml(r.batchNo)}</td>
        <td>${r.expiryDate ? escapeHtml(formatDate(r.expiryDate)) : "—"}</td>
        <td style="text-align:right;"><strong>${r.quantity + (r.freeQuantity || 0)}</strong></td>
        <td style="border-bottom:1px dashed #999;"></td>
      </tr>
    `)
    .join("");

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Schedule H / H1 Register - ${escapeHtml(storeInfo?.name || "RxSync Pharmacy")}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 11px; color: #111; margin: 0; padding: 10px; }
          .header { text-align: center; border-bottom: 2px solid #222; padding-bottom: 8px; margin-bottom: 12px; }
          .store-name { font-size: 18px; font-weight: bold; text-transform: uppercase; }
          .reg-title { font-size: 14px; font-weight: bold; margin-top: 4px; text-decoration: underline; }
          .meta { font-size: 11px; color: #444; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10.5px; }
          th, td { border: 1px solid #444; padding: 5px 6px; }
          th { background-color: #f0f0f0; font-weight: bold; text-align: left; }
          .footer { margin-top: 25px; display: flex; justify-content: space-between; font-size: 11px; }
          @media print {
            .no-print { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 12px; display: flex; justify-content: flex-end; gap: 8px;">
          <button onclick="window.print()" style="padding: 6px 14px; background: #059669; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 12px;">
            🖨 Print / Save as PDF
          </button>
          <button onclick="window.close()" style="padding: 6px 14px; background: #e5e7eb; color: #374151; border: 1px solid #d1d5db; border-radius: 4px; cursor: pointer; font-size: 12px;">
            Close
          </button>
        </div>
        <div class="header">
          <div class="store-name">${escapeHtml(storeInfo?.name || "PHARMACY STORE")}</div>
          <div class="meta">${escapeHtml(storeInfo?.address || "")} ${storeInfo?.phone ? `| Ph: ${escapeHtml(storeInfo.phone)}` : ""} ${storeInfo?.gstin ? `| GSTIN: ${escapeHtml(storeInfo.gstin)}` : ""}</div>
          <div class="reg-title">SCHEDULE H / H1 / RESTRICTED DRUG DISPENSING REGISTER (औषध निरीक्षक रजिस्टर)</div>
          <div class="meta">Under Drugs &amp; Cosmetics Rules 1945 | Period: <strong>${escapeHtml(periodLabel)}</strong> | Total Entries: <strong>${records.length}</strong></div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:30px;text-align:center;">Sr</th>
              <th style="width:75px;">Date</th>
              <th style="width:85px;">Bill No</th>
              <th>Patient Name &amp; Contact</th>
              <th>Prescriber / RMP Doctor</th>
              <th>Drug &amp; Salt Composition</th>
              <th style="width:75px;">Batch No</th>
              <th style="width:65px;">Expiry</th>
              <th style="width:45px;text-align:right;">Qty</th>
              <th style="width:75px;">Signature</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <div class="footer">
          <div>Certified that above Schedule H/H1 drugs were dispensed against valid RMP prescriptions.</div>
          <div style="text-align:right;"><strong>Registered Pharmacist Signature &amp; Stamp</strong></div>
        </div>
        <script>
          setTimeout(function() { window.print(); }, 250);
        </script>
      </body>
    </html>
  `);
  printWindow.document.close();
}

// Opening -> Receipt -> Issue -> Closing, qty + value each, plus Dump qty —
// mirrors a real distributor's own printed "Stock & Sales Analysis" report
// layout. Shared by the Stock Statement tab (all medicines) and the Company
// Wise tab's drill-down (medicines scoped to one company), so both can never
// silently drift out of sync in layout.
function StockStatementTable({ rows, showCompany = true, costVisible = true }: { rows: StockStatementRow[]; showCompany?: boolean; costVisible?: boolean }) {
  if (rows.length === 0) {
    return <div className="px-6 pb-6 text-sm text-muted-foreground">No stock activity for this period.</div>;
  }
  // Value columns here are at-cost (purchase_price), unlike Issue Value
  // (what was billed) — masked to "Hidden" rather than a misleading ₹0.00
  // for a role without cost visibility (RX-006 fix). A single render is
  // always one role, so this never mixes real and masked rows.
  const formatCost = (value: number) => (costVisible ? formatCurrency(value) : "Hidden");

  const totalOpeningQty = rows.reduce((sum, r) => sum + r.openingQty, 0);
  const totalOpeningValue = rows.reduce((sum, r) => sum + r.openingValue, 0);
  const totalReceiptQty = rows.reduce((sum, r) => sum + r.receiptQty, 0);
  const totalReceiptValue = rows.reduce((sum, r) => sum + r.receiptValue, 0);
  const totalIssueQty = rows.reduce((sum, r) => sum + r.issueQty, 0);
  const totalIssueFreeQty = rows.reduce((sum, r) => sum + r.issueFreeQty, 0);
  const totalIssueValue = rows.reduce((sum, r) => sum + r.issueValue, 0);
  const totalClosingQty = rows.reduce((sum, r) => sum + r.closingQty, 0);
  const totalClosingValue = rows.reduce((sum, r) => sum + r.closingValue, 0);
  const totalDumpQty = rows.reduce((sum, r) => sum + r.dumpQty, 0);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead rowSpan={2} className="align-bottom">Medicine</TableHead>
          {showCompany && <TableHead rowSpan={2} className="align-bottom">Company</TableHead>}
          <TableHead colSpan={2} className="text-center border-l border-border">Opening</TableHead>
          <TableHead colSpan={2} className="text-center border-l border-border">Receipt</TableHead>
          <TableHead colSpan={2} className="text-center border-l border-border">Issue</TableHead>
          <TableHead colSpan={2} className="text-center border-l border-border">Closing</TableHead>
          <TableHead rowSpan={2} className="text-right align-bottom border-l border-border">Dump</TableHead>
        </TableRow>
        <TableRow>
          <TableHead className="text-right border-l border-border">Qty</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="text-right border-l border-border">Qty</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="text-right border-l border-border">Qty</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="text-right border-l border-border">Qty</TableHead>
          <TableHead className="text-right">Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.name}>
            <TableCell className="font-medium">{row.name}</TableCell>
            {showCompany && <TableCell className="text-muted-foreground">{row.company}</TableCell>}
            <TableCell className="text-right text-muted-foreground border-l border-border">{row.openingQty}</TableCell>
            <TableCell className="text-right text-muted-foreground">{formatCost(row.openingValue)}</TableCell>
            <TableCell className="text-right text-muted-foreground border-l border-border">{row.receiptQty > 0 ? `+${row.receiptQty}` : "—"}</TableCell>
            <TableCell className="text-right text-muted-foreground">{row.receiptValue > 0 ? formatCost(row.receiptValue) : "—"}</TableCell>
            <TableCell className="text-right text-warning font-medium border-l border-border">
              {row.issueQty > 0 ? `−${row.issueQty}` : "—"}
              {row.issueFreeQty > 0 ? <span className="ml-1 text-xs font-normal">({row.issueFreeQty} free)</span> : null}
            </TableCell>
            <TableCell className="text-right">{formatCurrency(row.issueValue)}</TableCell>
            <TableCell className="text-right font-semibold border-l border-border">{row.closingQty}</TableCell>
            <TableCell className="text-right font-semibold">{formatCost(row.closingValue)}</TableCell>
            <TableCell className="text-right border-l border-border">
              {row.dumpQty > 0 ? <span className="text-destructive font-medium">{row.dumpQty}</span> : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
          <TableCell colSpan={showCompany ? 2 : 1} className="font-bold">Total</TableCell>
          <TableCell className="text-right font-bold border-l border-border">{totalOpeningQty}</TableCell>
          <TableCell className="text-right font-bold">{formatCost(totalOpeningValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">{totalReceiptQty > 0 ? `+${totalReceiptQty}` : "—"}</TableCell>
          <TableCell className="text-right font-bold">{totalReceiptValue > 0 ? formatCost(totalReceiptValue) : "—"}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">
            {totalIssueQty > 0 ? `−${totalIssueQty}` : "—"}
            {totalIssueFreeQty > 0 ? <span className="ml-1 text-xs font-normal">({totalIssueFreeQty} free)</span> : null}
          </TableCell>
          <TableCell className="text-right font-bold">{formatCurrency(totalIssueValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">{totalClosingQty}</TableCell>
          <TableCell className="text-right font-bold">{formatCost(totalClosingValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">
            {totalDumpQty > 0 ? <span className="text-destructive font-bold">{totalDumpQty}</span> : "—"}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

/**
 * Company-wise report for two or more ticked companies: their combined totals, a side-by-side comparison with each
 * one's share of the selection's sales, then each company's stock statement. Wrapped in statementRef so "Download
 * PDF" captures the whole selection.
 */
function MultiCompanyStatement({
  companies,
  companyDetails,
  stockStatement,
  costVisible,
  statementRef,
  onClear,
  onOpen,
}: {
  companies: string[];
  companyDetails: CompanyDetailRow[];
  stockStatement: StockStatementRow[];
  costVisible: boolean;
  statementRef: React.RefObject<HTMLDivElement | null>;
  onClear: () => void;
  onOpen: (company: string) => void;
}) {
  // Same fallback as the one-company view: a brand with stock movement but no sales in range still has a line.
  const rows = companies.map((company) => {
    const sales = companyDetails.find((c) => c.company === company);
    const stock = stockStatement.filter((r) => r.company === company);
    return {
      company,
      stock,
      qty: sales ? sales.totalQuantity : stock.reduce((s, r) => s + r.issueQty, 0),
      free: sales ? sales.totalFreeQuantity : stock.reduce((s, r) => s + r.issueFreeQty, 0),
      revenue: sales ? sales.totalRevenue : stock.reduce((s, r) => s + r.issueValue, 0),
    };
  });
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const totalFree = rows.reduce((s, r) => s + r.free, 0);
  const ranked = [...rows].sort((a, b) => b.revenue - a.revenue);

  return (
    <div className="flex flex-col gap-6" ref={statementRef}>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-muted/40 p-4">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{companies.length} companies selected</h3>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{companies.join(" · ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="block text-xs text-muted-foreground">Total Revenue</span>
            <span className="text-base font-bold text-primary tabular-nums">{formatCurrency(totalRevenue)}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">Items Sold</span>
            <span className="text-base font-bold tabular-nums">
              {totalQty}
              {totalFree > 0 ? <span className="ml-1 text-xs font-normal text-warning">(+{totalFree} free)</span> : null}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onClear} data-pdf-hide>
            Show All Brands
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Company / Brand</TableHead>
              <TableHead className="text-right">Quantity Sold</TableHead>
              <TableHead className="text-right">Sales Revenue</TableHead>
              <TableHead className="min-w-[9rem]">Share of selection</TableHead>
              <TableHead className="text-right print:hidden" data-pdf-hide>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ranked.map((r) => {
              const pct = totalRevenue > 0 ? Math.round((r.revenue / totalRevenue) * 1000) / 10 : 0;
              return (
                <TableRow key={r.company}>
                  <TableCell className="font-medium">{r.company}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.qty}
                    {r.free > 0 ? <span className="ml-1 text-xs text-warning">(+{r.free} free)</span> : null}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(r.revenue)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 min-w-[4rem] flex-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{pct}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right print:hidden" data-pdf-hide>
                    <Button variant="ghost" size="sm" onClick={() => onOpen(r.company)}>
                      Only this
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow className="border-t-2 border-border bg-muted/50 font-semibold">
              <TableCell className="font-bold">Total</TableCell>
              <TableCell className="text-right font-bold tabular-nums">
                {totalQty}
                {totalFree > 0 ? <span className="ml-1 text-xs font-normal text-warning">(+{totalFree} free)</span> : null}
              </TableCell>
              <TableCell className="text-right font-bold tabular-nums">{formatCurrency(totalRevenue)}</TableCell>
              <TableCell />
              <TableCell className="print:hidden" data-pdf-hide />
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      {rows.map((r) =>
        r.stock.length > 0 ? (
          <div key={r.company} className="flex flex-col gap-3 border-t pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-base font-semibold">{r.company}</h4>
              <span className="text-sm text-muted-foreground tabular-nums">
                {r.qty}
                {r.free > 0 ? ` (+${r.free} free)` : ""} sold · {formatCurrency(r.revenue)}
              </span>
            </div>
            <StockStatementTable rows={r.stock} showCompany={false} costVisible={costVisible} />
          </div>
        ) : null,
      )}
    </div>
  );
}

export function ReportsClient({
  days,
  salesData,
  totalSales,
  totalOrders,
  lowStock,
  expiring,
  invoices,
  productBreakdown,
  companyBreakdown,
  areaBreakdown,
  stockistBreakdown,
  creditNotes,
  stockIssues,
  stockStatement,
  companyDetails = [],
  scheduleHRecords = [],
  storeInfo = null,
  fromParam,
  toParam,
  costVisible = true,
  canReturnToSupplier = false,
}: {
  days: number;
  salesData: SalesData;
  totalSales: number;
  totalOrders: number;
  lowStock: LowStockData;
  expiring: ExpiringData;
  invoices: {
    id: number;
    sale_number: string;
    sale_date: string;
    total: number;
    payment_mode: string;
    customer_name: string | null;
    customer_phone: string | null;
  }[];
  productBreakdown: BreakdownRow[];
  companyBreakdown: BreakdownRow[];
  areaBreakdown: BreakdownRow[];
  stockistBreakdown: StockistRow[];
  creditNotes: { saleReturns: ReturnRow[]; purchaseReturns: ReturnRow[]; supplierReturns?: ReturnRow[] };
  stockIssues: StockIssueRow[];
  stockStatement: StockStatementRow[];
  companyDetails?: CompanyDetailRow[];
  scheduleHRecords?: ScheduleHRecord[];
  storeInfo?: StoreInfo | null;
  fromParam?: string;
  toParam?: string;
  // Whether this role can see purchase_price-derived figures — v_medicine_batches
  // already returns null cost to the query for an unauthorized role (RX-006 fix,
  // 2026-09-22), so stockStatement's cost-based Value fields are already 0 by the
  // time they reach this component; this flag exists purely so the UI shows an
  // explicit "hidden" indicator instead of a misleading ₹0.00 (never a second
  // security boundary — the DB grant is the real one). A single request is always
  // one role, never mixed, so this is one flag for the whole table, not per-row.
  costVisible?: boolean;
  // Owner / pharmacist (the Return to Supplier page sends anyone else back).
  canReturnToSupplier?: boolean;
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isExportingDetailed, setIsExportingDetailed] = useState(false);
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area" | "stockist">("product");
  const [creditNoteView, setCreditNoteView] = useState<"sale" | "purchase" | "supplier">("sale");
  // Any number of companies; none ticked = all. selectedCompany is the single-company view's name ("all" otherwise),
  // so the one-company statement below works as before; two or more get the combined view.
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const selectedCompany = selectedCompanies.length === 1 ? selectedCompanies[0] : "all";
  const isMultiCompany = selectedCompanies.length > 1;
  const [companySearch, setCompanySearch] = useState<string>("");
  const [showFullCompanyReport, setShowFullCompanyReport] = useState(false);
  const [scheduleHSearch, setScheduleHSearch] = useState<string>("");

  const [fromDate, setFromDate] = useState(fromParam ?? "");
  const [toDate, setToDate] = useState(toParam ?? "");
  const [showCustomDates, setShowCustomDates] = useState(Boolean(fromParam && toParam));

  // Mirrors Marg's Stock & Sales Analysis dialog default ("Transaction Only :
  // Yes") — most stores carry far more catalog items than actually moved in
  // any given period, so defaulting to "only items with activity" keeps the
  // report focused instead of drowning real movement in flat opening=closing rows.
  const [stockStatementTransactionOnly, setStockStatementTransactionOnly] = useState(true);

  // Captures exactly the single-company statement currently on screen (the
  // user has already picked one company, so there's nothing else to isolate)
  // — no off-screen iframe/separate page needed, unlike the invoice PDF flow.
  const companyStatementRef = useRef<HTMLDivElement>(null);
  const [isDownloadingStatementPdf, setIsDownloadingStatementPdf] = useState(false);

  const handleDownloadCompanyStatementPdf = async (companyName: string) => {
    if (!companyStatementRef.current) return;
    setIsDownloadingStatementPdf(true);
    try {
      const blob = await generateElementPdfBlob(companyStatementRef.current);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rxsync_brand_${companyName.replace(/\s+/g, "_")}_stock_statement.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Stock statement PDF generation failed:", e);
      toast.error("Could not generate the PDF. Please try again.");
    } finally {
      setIsDownloadingStatementPdf(false);
    }
  };

  const filteredScheduleHRecords = useMemo(() => {
    if (!scheduleHSearch.trim()) return scheduleHRecords;
    const q = scheduleHSearch.toLowerCase().trim();
    return scheduleHRecords.filter(
      (r) =>
        r.medicineName.toLowerCase().includes(q) ||
        (r.genericName && r.genericName.toLowerCase().includes(q)) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.customerPhone && r.customerPhone.includes(q)) ||
        r.saleNumber.toLowerCase().includes(q) ||
        r.batchNo.toLowerCase().includes(q) ||
        (r.prescriptionNote && r.prescriptionNote.toLowerCase().includes(q)),
    );
  }, [scheduleHRecords, scheduleHSearch]);

  const uniqueCompaniesFromStock = Array.from(
    new Set(stockStatement.map((r) => r.company))
  ).filter(Boolean).sort();

  const allSelectableCompanies = Array.from(
    new Set([
      ...(companyDetails ?? []).map((c) => c.company),
      ...uniqueCompaniesFromStock,
    ])
  ).filter(Boolean).sort();

  // "Has activity" = something actually moved this period — not just net
  // qty change (a purchase + a sale of the same qty nets to zero but is
  // still real activity), so check the movement columns directly and only
  // fall back to the opening/closing delta for movement types (e.g. a plain
  // "correction" adjustment) that don't have their own dedicated column here.
  const filteredStockStatement = useMemo(() => {
    if (!stockStatementTransactionOnly) return stockStatement;
    return stockStatement.filter(
      (r) => r.receiptQty > 0 || r.issueQty > 0 || r.dumpQty > 0 || r.openingQty !== r.closingQty,
    );
  }, [stockStatement, stockStatementTransactionOnly]);

  const REPORT_LABELS: Record<string, string> = {
  sales: "Daily Sales Trend",
  invoices: "All Invoices",
  breakdown: "Sales Breakdown",
  gst: "GST Reports & JSON",
  scheduleH: "Schedule H/H1",
  companyWise: "Company Wise Sales",
  creditNotes: "Credit Notes",
  stockStatement: "Stock Valuation",
  lowStock: "Low Stock",
  expiring: "Expiring Batches",
  stockIssue: "Stock Discard",
};

const VALID_TABS = ["sales", "invoices", "gst", "scheduleH", "companyWise", "breakdown", "creditNotes", "stockIssue", "stockStatement", "lowStock", "expiring"];
  const tabParam = searchParams.get("tab");
  // GST filing exports are for the roles that can see cost (owner/pharmacist/accountant); staff don't get the tab.
  // Phone report menu: open only for the tab it was opened on, so picking a report closes it by itself.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const activeTab = tabParam && VALID_TABS.includes(tabParam) && (tabParam !== "gst" || costVisible) ? tabParam : "sales";
  const menuOpen = menuFor === activeTab;

  const handleTabChange = (val: string | null) => {
    if (!val) return;
    const params = new URLSearchParams(searchParams.toString());
    if (val === "sales") params.delete("tab");
    else params.set("tab", val);
    router.push(`?${params.toString()}`, { scroll: false });
  };

  const handleRangeChange = (val: string | null) => {
    if (!val) return;
    if (val === "custom") {
      setShowCustomDates(true);
    } else {
      setShowCustomDates(false);
      const params = new URLSearchParams(searchParams.toString());
      params.delete("from");
      params.delete("to");
      params.set("days", val);
      router.push(`?${params.toString()}`);
    }
  };

  const applyCustomDates = () => {
    if (!fromDate || !toDate) {
      toast.error("Please pick both start and end dates");
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete("days");
    params.set("from", fromDate);
    params.set("to", toDate);
    router.push(`?${params.toString()}`);
  };

  const handleDetailedExport = async () => {
    try {
      setIsExportingDetailed(true);
      const csvContent = await getDetailedSalesCSV(days);
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `rxsync_detailed_sales_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Detailed report exported");
    } catch {
      toast.error("Failed to export detailed report");
    } finally {
      setIsExportingDetailed(false);
    }
  };

  const [isDownloadingWorkbook, setIsDownloadingWorkbook] = useState(false);
  const [isExportingGSTRCSV, setIsExportingGSTRCSV] = useState<string | null>(null);

  // GST filing is period-based (a calendar month, or a quarter under the
  // QRMP scheme most single-store pharmacies qualify for), never the rolling
  // "last N days" window the rest of this page uses — a return whose
  // declared period doesn't match its invoice dates is a real filing error,
  // not just an inaccuracy. Defaults to the current month.
  const nowForGst = new Date();
  const [gstPeriodType, setGstPeriodType] = useState<"month" | "quarter">("month");
  const [gstMonthValue, setGstMonthValue] = useState(
    `${nowForGst.getFullYear()}-${String(nowForGst.getMonth() + 1).padStart(2, "0")}`,
  );
  // FY-aligned quarter (Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar) matching the
  // GSTN QRMP convention — see filingPeriodRange in lib/gstr1.ts for why
  // this isn't a plain calendar quarter.
  const defaultFyStartYear = nowForGst.getMonth() + 1 >= 4 ? nowForGst.getFullYear() : nowForGst.getFullYear() - 1;
  const defaultQuarter = (Math.floor((((nowForGst.getMonth() + 1) - 4 + 12) % 12) / 3) + 1) as 1 | 2 | 3 | 4;
  const [gstQuarterValue, setGstQuarterValue] = useState(`${defaultFyStartYear}-Q${defaultQuarter}`);

  // Always computed fresh from "now" on every render (never a hardcoded
  // list), so this naturally slides forward as real time passes — no app
  // update needed when a new quarter starts. Starts 2 quarters ahead of the
  // current one (a store may want to check/prepare an upcoming period, even
  // though it won't have data yet) and runs 13 quarters back (~3+ years),
  // enough runway that this rarely needs revisiting.
  const gstQuarterOptions = (() => {
    const opts: { value: string; label: string }[] = [];
    const quarterLabels: Record<number, string> = { 1: "Apr – Jun", 2: "Jul – Sep", 3: "Oct – Dec", 4: "Jan – Mar" };
    let fy = defaultFyStartYear;
    let q = defaultQuarter;
    for (let i = 0; i < 2; i++) {
      q += 1;
      if (q > 4) {
        q = 1;
        fy += 1;
      }
    }
    for (let i = 0; i < 16; i++) {
      const calendarYear = q === 4 ? fy + 1 : fy;
      opts.push({ value: `${fy}-Q${q}`, label: `${quarterLabels[q]} ${calendarYear}` });
      q -= 1;
      if (q < 1) {
        q = 4;
        fy -= 1;
      }
    }
    return opts;
  })();

  function buildFilingPeriod(): FilingPeriod {
    if (gstPeriodType === "month") {
      const [y, m] = gstMonthValue.split("-").map(Number);
      return { type: "month", year: y, month: m };
    }
    const [fyStr, qStr] = gstQuarterValue.split("-Q");
    return { type: "quarter", fyStartYear: Number(fyStr), quarter: Number(qStr) as 1 | 2 | 3 | 4 };
  }

  function gstPeriodLabel(): string {
    if (gstPeriodType === "month") {
      const [y, m] = gstMonthValue.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    }
    return gstQuarterOptions.find((o) => o.value === gstQuarterValue)?.label ?? gstQuarterValue;
  }

  // "2026-11" or "2026-Q3": the key /dashboard/reports/gstr1 and lib/gstr1.ts understand.
  const gstPeriodKey = () => (gstPeriodType === "month" ? gstMonthValue : gstQuarterValue);

  // One .xlsx with every GSTR-1 table in the offline tool's layout + Checks/Summary/GSTR-3B (route.ts next door).
  const handleDownloadWorkbook = async () => {
    try {
      setIsDownloadingWorkbook(true);
      const res = await fetch(`/dashboard/reports/gstr1?period=${encodeURIComponent(gstPeriodKey())}`);
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `GSTR1-${gstPeriodKey()}.xlsx`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("GSTR-1 workbook downloaded. Check its \"Checks\" sheet before filing.");
    } catch (err) {
      toast.error("Could not build the GSTR-1 workbook: " + (err instanceof Error ? err.message : "Error"));
    } finally {
      setIsDownloadingWorkbook(false);
    }
  };

  const handleExportGSTRCSV = async (type: GstrExportType) => {
    try {
      setIsExportingGSTRCSV(type);
      const csvStr = await getGSTRReportCSV(type, buildFilingPeriod());
      const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `GSTR1_${type.toUpperCase()}_${gstPeriodKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`GSTR-1 ${type.toUpperCase()} CSV exported successfully!`);
    } catch (err) {
      toast.error("Failed to export CSV: " + (err instanceof Error ? err.message : "Error"));
    } finally {
      setIsExportingGSTRCSV(null);
    }
  };

  // Preview modal state for GST files
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewType, setPreviewType] = useState<GstrExportType | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewData, setPreviewData] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  const handlePreviewGSTR = async (type: GstrExportType) => {
    try {
      setIsPreviewLoading(true);
      setPreviewType(type);
      setPreviewModalOpen(true);
      setIsCopied(false);

      const titleMap: Record<GstrExportType, string> = {
        checks: "GSTR-1 checks: fix these before filing",
        b2b: "GSTR-1 B2B invoices (table 4)",
        b2c: "GSTR-1 B2CS (table 7, net of walk-in credit notes)",
        cdnr: "GSTR-1 credit notes to registered customers (CDNR, table 9B)",
        hsn: "GSTR-1 HSN summary, B2C (table 12)",
        hsnb2b: "GSTR-1 HSN summary, B2B (table 12)",
        gstr3b: "GSTR-3B table 3.1 outward supplies",
        docissue: "Documents issued (table 13)",
      };
      setPreviewTitle(titleMap[type]);
      const csvStr = await getGSTRReportCSV(type, buildFilingPeriod());
      setPreviewData(csvStr);
    } catch (err) {
      toast.error("Failed to generate file preview: " + (err instanceof Error ? err.message : "Error"));
      setPreviewModalOpen(false);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleCopyPreviewData = () => {
    if (!previewData) return;
    const textToCopy = typeof previewData === "string" ? previewData : JSON.stringify(previewData, null, 2);
    navigator.clipboard.writeText(textToCopy);
    setIsCopied(true);
    toast.success("Preview data copied to clipboard!");
    setTimeout(() => setIsCopied(false), 2000);
  };

  const parsedPreviewCSV = useMemo(() => {
    if (!previewData || typeof previewData !== "string") {
      return { headers: [], rows: [] };
    }
    const lines = previewData.split("\n").filter((l) => l.trim() !== "");
    if (lines.length === 0) return { headers: [], rows: [] };

    const parseLine = (line: string) => {
      const cells: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === ',' && !inQuotes) {
          cells.push(current.trim());
          current = "";
        } else {
          current += char;
        }
      }
      cells.push(current.trim());
      return cells;
    };

    const headers = parseLine(lines[0]);
    const rows = lines.slice(1).map((l) => parseLine(l));
    return { headers, rows };
  }, [previewData]);

  // Same masking-display rule as StockStatementTable's formatCost — cost
  // columns in the exported CSV shouldn't show a literal "0.00" either.
  const csvCost = (value: number) => (costVisible ? value.toFixed(2) : "Hidden");

  const downloadCSV = (type: "sales" | "lowStock" | "expiring" | "stockStatement") => {
    let csvContent = "data:text/csv;charset=utf-8,";

    if (type === "sales") {
      csvContent += "Date,Total Sales\n";
      salesData.forEach((row) => {
        csvContent += `"${formatDate(row.date)}","${row.total}"\n`;
      });
    } else if (type === "lowStock") {
      csvContent += "Medicine,Stock,Reorder Level,Sells Per Week,Days of Stock Left,Last Stockist\n";
      lowStock.forEach((row) => {
        csvContent += `"${row.name}","${row.total_quantity_on_hand} ${row.unit_label ?? ""}","${row.reorder_level}","${row.unitsPerWeek ?? "No recent sales"}","${row.daysOfStockLeft ?? "No recent sales"}","${row.lastSupplierName ?? ""}"\n`;
      });
    } else if (type === "expiring") {
      csvContent += "Medicine,Batch No,Expiry Date,Quantity,Days to Expiry\n";
      expiring.forEach((row) => {
        csvContent += `"${row.medicine_name}","${row.batch_no}","${formatDate(row.expiry_date)}","${row.quantity_on_hand}","${row.days_to_expiry}"\n`;
      });
    } else if (type === "stockStatement") {
      csvContent += "Medicine,Company,Opening Qty,Opening Value,Receipt Qty,Receipt Value,Issue Qty,Of Which Free,Issue Value,Closing Qty,Closing Value,Dump Qty\n";
      filteredStockStatement.forEach((row) => {
        csvContent += `"${row.name}","${row.company}","${row.openingQty}","${csvCost(row.openingValue)}","${row.receiptQty}","${csvCost(row.receiptValue)}","${row.issueQty}","${row.issueFreeQty}","${row.issueValue.toFixed(2)}","${row.closingQty}","${csvCost(row.closingValue)}","${row.dumpQty}"\n`;
      });
      const tOpQty = filteredStockStatement.reduce((sum, r) => sum + r.openingQty, 0);
      const tOpVal = filteredStockStatement.reduce((sum, r) => sum + r.openingValue, 0);
      const tRecQty = filteredStockStatement.reduce((sum, r) => sum + r.receiptQty, 0);
      const tRecVal = filteredStockStatement.reduce((sum, r) => sum + r.receiptValue, 0);
      const tIssQty = filteredStockStatement.reduce((sum, r) => sum + r.issueQty, 0);
      const tIssFree = filteredStockStatement.reduce((sum, r) => sum + r.issueFreeQty, 0);
      const tIssVal = filteredStockStatement.reduce((sum, r) => sum + r.issueValue, 0);
      const tCloQty = filteredStockStatement.reduce((sum, r) => sum + r.closingQty, 0);
      const tCloVal = filteredStockStatement.reduce((sum, r) => sum + r.closingValue, 0);
      const tDumpQty = filteredStockStatement.reduce((sum, r) => sum + r.dumpQty, 0);
      csvContent += `"TOTAL","","${tOpQty}","${csvCost(tOpVal)}","${tRecQty}","${csvCost(tRecVal)}","${tIssQty}","${tIssFree}","${tIssVal.toFixed(2)}","${tCloQty}","${csvCost(tCloVal)}","${tDumpQty}"\n`;
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `rxsync_report_${type}_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // One combined export/on-screen report: every company as its own section
  // (name + subtotal row), stacked in the same revenue-descending order as
  // the summary table — mirrors a real distributor's printed "Stock & Sales
  // Analysis" report, which lists every brand one after another in a single
  // document rather than requiring the company-at-a-time drill-down above.
  const downloadFullCompanyStatementCSV = () => {
    const headers = ["Company", "Medicine", "Opening Qty", "Opening Value", "Receipt Qty", "Receipt Value", "Issue Qty", "Of Which Free", "Issue Value", "Closing Qty", "Closing Value", "Dump Qty"];
    const rows: (string | number)[][] = [];
    // allSelectableCompanies (sales OR stock-movement activity), not
    // companyDetails (sales only) — otherwise a company with purchases/
    // adjustments but zero sales in range would render on-screen in the
    // Full Report view above but silently drop out of this export.
    allSelectableCompanies.forEach((compName) => {
      const compRows = stockStatement.filter((r) => r.company === compName);
      if (compRows.length === 0) return;
      compRows.forEach((r) => {
        rows.push([compName, r.name, r.openingQty, csvCost(r.openingValue), r.receiptQty, csvCost(r.receiptValue), r.issueQty, r.issueFreeQty, r.issueValue.toFixed(2), r.closingQty, csvCost(r.closingValue), r.dumpQty]);
      });
      rows.push([
        compName, "Subtotal",
        compRows.reduce((s, r) => s + r.openingQty, 0), csvCost(compRows.reduce((s, r) => s + r.openingValue, 0)),
        compRows.reduce((s, r) => s + r.receiptQty, 0), csvCost(compRows.reduce((s, r) => s + r.receiptValue, 0)),
        compRows.reduce((s, r) => s + r.issueQty, 0), compRows.reduce((s, r) => s + r.issueFreeQty, 0), compRows.reduce((s, r) => s + r.issueValue, 0).toFixed(2),
        compRows.reduce((s, r) => s + r.closingQty, 0), csvCost(compRows.reduce((s, r) => s + r.closingValue, 0)),
        compRows.reduce((s, r) => s + r.dumpQty, 0),
      ]);
    });
    downloadRows(`rxsync_stock_statement_all_companies_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const breakdownRows =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : breakdownView === "area" ? areaBreakdown : [];
  const returnRows =
    creditNoteView === "sale" ? creditNotes.saleReturns : creditNoteView === "supplier" ? (creditNotes.supplierReturns ?? []) : creditNotes.purchaseReturns;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{t("title")}</h2>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium">Date Range:</span>
          <Select
            value={fromParam && toParam ? "custom" : days.toString()}
            onValueChange={handleRangeChange}
          >
            <SelectTrigger className="w-[10rem] bg-background">
              <SelectValue>
                {(v: string) =>
                  ({ "7": "Last 7 Days", "15": "Last 15 Days", "30": "Last 30 Days", "90": "Last 90 Days", custom: "Custom Date Range" })[v] ?? `Last ${v} Days`
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 Days</SelectItem>
              <SelectItem value="15">Last 15 Days</SelectItem>
              <SelectItem value="30">Last 30 Days</SelectItem>
              <SelectItem value="90">Last 90 Days</SelectItem>
              <SelectItem value="custom">Custom Date Range</SelectItem>
            </SelectContent>
          </Select>

          {(showCustomDates || (fromParam && toParam)) && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-[8.75rem] h-9 text-xs bg-background"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-[8.75rem] h-9 text-xs bg-background"
              />
              <Button size="sm" className="h-9 text-xs" onClick={applyCustomDates}>
                Apply
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <MetricCard label="Total Sales" value={formatCurrency(totalSales)} hint={fromParam && toParam ? `${fromParam} to ${toParam}` : `Last ${days} days`} />
        <MetricCard label="Total Orders" value={totalOrders.toString()} hint={fromParam && toParam ? `${fromParam} to ${toParam}` : `Last ${days} days`} />
        <button type="button" onClick={() => handleTabChange("lowStock")} className="text-left">
          <MetricCard label="Low Stock Items" value={lowStock.length.toString()} hint="Needs reorder" tone={lowStock.length > 0 ? "warning" : "default"} className="hover:border-primary/40 transition-colors" />
        </button>
        <button type="button" onClick={() => handleTabChange("expiring")} className="text-left">
          <MetricCard label="Expiring Batches" value={expiring.length.toString()} hint="Within 90 days" tone={expiring.length > 0 ? "warning" : "default"} className="hover:border-primary/40 transition-colors" />
        </button>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        {/* 3 Side-by-Side Categorized Report Header Cards */}
        {/* Phones: one compact picker instead of three long lists, so the report itself starts right under it. */}
        <button
          type="button"
          onClick={() => setMenuFor(menuOpen ? null : activeTab)}
          aria-expanded={menuOpen}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-2 text-left shadow-xs transition-colors active:scale-[0.99] md:hidden"
        >
          <span className="min-w-0">
            <span className="block text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">Report</span>
            <span className="block truncate text-sm font-semibold">{REPORT_LABELS[activeTab] ?? "Reports"}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
            {menuOpen ? "Close" : "Change"}
            <ChevronDown className={cn("size-4 transition-transform", menuOpen && "rotate-180")} />
          </span>
        </button>
        <div className={cn("my-2 grid grid-cols-1 gap-4 md:grid-cols-3", !menuOpen && "max-md:hidden")}>
          {/* Card 1: Sales & Revenue */}
          <Card className="border border-border/70 shadow-xs rounded-2xl p-4 bg-card">
            <div className="flex flex-col gap-3">
              <div className="px-1 text-[0.6875rem] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Sales &amp; Revenue</span>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleTabChange("sales")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "sales"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <TrendingUp className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Daily Sales Trend</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("invoices")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "invoices"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <FileText className="w-4 h-4 shrink-0 opacity-80" />
                  <span>All Invoices</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("breakdown")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "breakdown"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <LayoutGrid className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Sales Breakdown</span>
                </button>

{costVisible ? (
                <button
                  type="button"
                  onClick={() => handleTabChange("gst")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "gst"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <FileCode className="w-4 h-4 shrink-0 opacity-80" />
                  <span>GST Reports &amp; JSON</span>
                </button>
) : null}
              </div>
            </div>
          </Card>

          {/* Card 2: Compliance & Audit */}
          <Card className="border border-border/70 shadow-xs rounded-2xl p-4 bg-card">
            <div className="flex flex-col gap-3">
              <div className="px-1 text-[0.6875rem] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Compliance &amp; Audit</span>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleTabChange("scheduleH")}
                  className={cn(
                    "flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "scheduleH"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ShieldCheck className="w-4 h-4 shrink-0 opacity-80" />
                    <span className="truncate">Schedule H/H1</span>
                  </div>
                  {scheduleHRecords.length > 0 && (
                    <Badge variant={activeTab === "scheduleH" ? "secondary" : "outline"} className="text-[0.625rem] px-1.5 py-0 font-bold shrink-0">
                      {scheduleHRecords.length}
                    </Badge>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("companyWise")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "companyWise"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Building2 className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Company Wise Sales</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("creditNotes")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "creditNotes"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <RotateCcw className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Credit Notes</span>
                </button>
              </div>
            </div>
          </Card>

          {/* Card 3: Stock & Inventory */}
          <Card className="border border-border/70 shadow-xs rounded-2xl p-4 bg-card">
            <div className="flex flex-col gap-3">
              <div className="px-1 text-[0.6875rem] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Stock &amp; Inventory</span>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleTabChange("stockStatement")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "stockStatement"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <ClipboardList className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Stock Valuation</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("lowStock")}
                  className={cn(
                    "flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "lowStock"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className={cn("w-4 h-4 shrink-0", activeTab === "lowStock" ? "text-primary-foreground" : "text-amber-600/80")} />
                    <span className="truncate">Low Stock</span>
                  </div>
                  {lowStock.length > 0 && (
                    <Badge variant="warning" className="text-[0.625rem] px-1.5 py-0 font-bold shrink-0">
                      {lowStock.length}
                    </Badge>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("expiring")}
                  className={cn(
                    "flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "expiring"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Clock className={cn("w-4 h-4 shrink-0", activeTab === "expiring" ? "text-primary-foreground" : "text-rose-600/80")} />
                    <span className="truncate">Expiring Batches</span>
                  </div>
                  {expiring.length > 0 && (
                    <Badge variant="destructive" className="text-[0.625rem] px-1.5 py-0 font-bold shrink-0">
                      {expiring.length}
                    </Badge>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange("stockIssue")}
                  className={cn(
                    "flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-semibold transition-all cursor-pointer text-left w-full",
                    activeTab === "stockIssue"
                      ? "bg-primary text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <PackageMinus className="w-4 h-4 shrink-0 opacity-80" />
                  <span>Stock Discard</span>
                </button>
              </div>
            </div>
          </Card>
        </div>

        <TabsList className="hidden" />

        <TabsContent value="sales" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-2">
              <CardTitle className="text-base font-semibold">Sales Trend</CardTitle>
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <Button variant="outline" size="sm" onClick={() => downloadCSV("sales")} className="h-8 gap-2 flex-1 sm:flex-initial justify-center">
                  <Download className="w-3.5 h-3.5" /> Export Summary
                </Button>
                <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2 flex-1 sm:flex-initial justify-center" loading={isExportingDetailed}>
                  <FileText className="w-3.5 h-3.5" /> {isExportingDetailed ? "Exporting..." : "Detailed Export"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <SalesTrendChart
                data={salesData}
                onRangeChange={(range) => {
                  if (range.type === "custom" && range.from && range.to) {
                    setFromDate(range.from);
                    setToDate(range.to);
                    router.push(`/dashboard/reports?from=${range.from}&to=${range.to}&tab=${activeTab}`);
                  } else if (range.type === "today") {
                    const today = new Date().toISOString().slice(0, 10);
                    setFromDate(today);
                    setToDate(today);
                    router.push(`/dashboard/reports?from=${today}&to=${today}&tab=${activeTab}`);
                  } else if (range.type === "yesterday") {
                    const yest = new Date();
                    yest.setDate(yest.getDate() - 1);
                    const yestStr = yest.toISOString().slice(0, 10);
                    setFromDate(yestStr);
                    setToDate(yestStr);
                    router.push(`/dashboard/reports?from=${yestStr}&to=${yestStr}&tab=${activeTab}`);
                  } else if (range.days) {
                    setFromDate("");
                    setToDate("");
                    router.push(`/dashboard/reports?days=${range.days}&tab=${activeTab}`);
                  }
                }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold">Daily Sales Breakdown</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Detailed day-by-day summary of orders, payment modes, and total revenue.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-2"
                onClick={() =>
                  downloadRows(
                    `rxsync_daily_sales_detailed_${new Date().toISOString().slice(0, 10)}.csv`,
                    ["Date", "Orders", "Avg Order Value", "Cash", "UPI/Card", "Udhaar/Credit", "Total Revenue"],
                    salesData.map((r) => [
                      formatDate(r.date),
                      r.orderCount ?? 0,
                      r.orderCount && r.orderCount > 0 ? (r.total / r.orderCount).toFixed(2) : "0.00",
                      (r.cashTotal ?? 0).toFixed(2),
                      ((r.upiTotal ?? 0) + (r.cardTotal ?? 0)).toFixed(2),
                      (r.creditTotal ?? 0).toFixed(2),
                      r.total.toFixed(2),
                    ])
                  )
                }
              >
                <Download className="w-3.5 h-3.5" /> Export Breakdown
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("date")}</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Avg Order Value</TableHead>
                    <TableHead className="text-right">Cash Sales</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">UPI / Card</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Udhaar / Credit</TableHead>
                    <TableHead className="text-right">{t("total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesData.map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="font-medium">
                        {formatDate(row.date)}
                        <span className="block text-[0.6875rem] font-normal text-muted-foreground sm:hidden">
                          UPI/Card {formatCurrency((row.upiTotal ?? 0) + (row.cardTotal ?? 0))}
                          {(row.creditTotal ?? 0) > 0 ? ` · Udhaar ${formatCurrency(row.creditTotal ?? 0)}` : ""}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-medium">{row.orderCount ?? 0}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">
                        {row.orderCount && row.orderCount > 0
                          ? formatCurrency(row.total / row.orderCount)
                          : formatCurrency(0)}
                      </TableCell>
                      <TableCell className="text-right">{formatCurrency(row.cashTotal ?? 0)}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">
                        {formatCurrency((row.upiTotal ?? 0) + (row.cardTotal ?? 0))}
                      </TableCell>
                      <TableCell className="hidden text-right font-medium text-warning sm:table-cell">
                        {formatCurrency(row.creditTotal ?? 0)}
                      </TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(row.total)}</TableCell>
                    </TableRow>
                  ))}
                  {salesData.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-6">
                        No sales data for this period
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                {salesData.length > 0 && (
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">{salesData.reduce((s, r) => s + (r.orderCount ?? 0), 0)}</TableCell>
                      <TableCell className="hidden text-right font-bold sm:table-cell">
                        {(() => {
                          const totOrders = salesData.reduce((s, r) => s + (r.orderCount ?? 0), 0);
                          const totRev = salesData.reduce((s, r) => s + r.total, 0);
                          return totOrders > 0 ? formatCurrency(totRev / totOrders) : formatCurrency(0);
                        })()}
                      </TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(salesData.reduce((s, r) => s + (r.cashTotal ?? 0), 0))}</TableCell>
                      <TableCell className="hidden text-right font-bold sm:table-cell">{formatCurrency(salesData.reduce((s, r) => s + (r.upiTotal ?? 0) + (r.cardTotal ?? 0), 0))}</TableCell>
                      <TableCell className="hidden text-right font-bold text-warning sm:table-cell">{formatCurrency(salesData.reduce((s, r) => s + (r.creditTotal ?? 0), 0))}</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(salesData.reduce((s, r) => s + r.total, 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
        {/* Company / Brand Wise Report */}
        <TabsContent value="companyWise" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between border-b pb-4">
              <div className="shrink min-w-0">
                <CardTitle className="text-base font-semibold">Company / Brand Wise Report</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Analyze sales performance and product metrics specifically by brand or manufacturing company.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap overflow-x-auto shrink-0 pb-1 sm:pb-0">
                {!showFullCompanyReport && (
                  <CompanyMultiSelect companies={allSelectableCompanies} selected={selectedCompanies} onChange={setSelectedCompanies} />
                )}
                {!showFullCompanyReport && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs gap-1.5 shrink-0 whitespace-nowrap"
                    onClick={() => {
                      if (isMultiCompany) {
                        const picked = new Set(selectedCompanies);
                        const rows = stockStatement.filter((r) => picked.has(r.company));
                        if (rows.length > 0) {
                          downloadRows(
                            `rxsync_brands_${selectedCompanies.length}_stock_statement_${new Date().toISOString().slice(0, 10)}.csv`,
                            ["Company", "Medicine", "Opening Qty", "Opening Value", "Receipt Qty", "Receipt Value", "Issue Qty", "Of Which Free", "Issue Value", "Closing Qty", "Closing Value", "Dump Qty"],
                            rows.map((r) => [r.company, r.name, r.openingQty, csvCost(r.openingValue), r.receiptQty, csvCost(r.receiptValue), r.issueQty, r.issueFreeQty, r.issueValue.toFixed(2), r.closingQty, csvCost(r.closingValue), r.dumpQty])
                          );
                        } else {
                          toast.info("Nothing to export: these companies have no stock or movement in this date range.");
                        }
                      } else if (selectedCompany === "all") {
                        downloadRows(
                          `rxsync_company_wise_${new Date().toISOString().slice(0, 10)}.csv`,
                          ["Company", "Total Quantity Sold", "Of Which Free", "Total Revenue"],
                          companyDetails.map((c) => [c.company, c.totalQuantity, c.totalFreeQuantity, c.totalRevenue.toFixed(2)])
                        );
                      } else {
                        // Looked up via stockStatement, not companyDetails
                        // (sales-only) — selectedCompany can now be a
                        // stock-only brand (purchases/adjustments but no
                        // sales in range) since the dropdown above lists
                        // allSelectableCompanies, and companyDetails.find
                        // would silently no-op the whole export for one.
                        const compStockRows = stockStatement.filter((r) => r.company === selectedCompany);
                        if (compStockRows.length > 0) {
                          downloadRows(
                            `rxsync_brand_${selectedCompany.replace(/\s+/g, "_")}_stock_statement.csv`,
                            ["Medicine", "Opening Qty", "Opening Value", "Receipt Qty", "Receipt Value", "Issue Qty", "Of Which Free", "Issue Value", "Closing Qty", "Closing Value", "Dump Qty"],
                            compStockRows.map((r) => [r.name, r.openingQty, csvCost(r.openingValue), r.receiptQty, csvCost(r.receiptValue), r.issueQty, r.issueFreeQty, r.issueValue.toFixed(2), r.closingQty, csvCost(r.closingValue), r.dumpQty])
                          );
                        }
                      }
                    }}
                  >
                    <Download className="w-3.5 h-3.5" /> Export Report
                  </Button>
                )}
                {!showFullCompanyReport && selectedCompanies.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs gap-1.5 shrink-0 whitespace-nowrap"
                    disabled={isDownloadingStatementPdf}
                    onClick={() => handleDownloadCompanyStatementPdf(isMultiCompany ? `${selectedCompanies.length}_companies` : selectedCompany)}
                  >
                    <FileText className="w-3.5 h-3.5" /> {isDownloadingStatementPdf ? "Generating..." : "Download PDF"}
                  </Button>
                )}
                <Button
                  variant={showFullCompanyReport ? "default" : "outline"}
                  size="sm"
                  className="h-9 text-xs gap-1.5 print:hidden shrink-0 whitespace-nowrap"
                  onClick={() => setShowFullCompanyReport((v) => !v)}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  {showFullCompanyReport ? "Back to Summary" : "Full Report (All Companies)"}
                </Button>
                <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5 print:hidden shrink-0 whitespace-nowrap" onClick={downloadFullCompanyStatementCSV}>
                  <Download className="w-3.5 h-3.5" /> Export Full Statement
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {showFullCompanyReport ? (
                <div className="flex flex-col gap-8">
                  {allSelectableCompanies.map((compName) => {
                    const compRows = stockStatement.filter((r) => r.company === compName);
                    if (compRows.length === 0) return null;
                    const salesComp = companyDetails?.find((c) => c.company === compName);
                    const totalQty = salesComp ? salesComp.totalQuantity : compRows.reduce((s, r) => s + r.issueQty, 0);
                    const totalFree = salesComp ? salesComp.totalFreeQuantity : compRows.reduce((s, r) => s + r.issueFreeQty, 0);
                    const totalRev = salesComp ? salesComp.totalRevenue : compRows.reduce((s, r) => s + r.issueValue, 0);
                    return (
                      <div key={compName} className="flex flex-col gap-3 border-b pb-8 last:border-b-0 last:pb-0">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <h3 className="font-semibold text-base">{compName}</h3>
                          <span className="text-sm text-muted-foreground">
                            {totalQty}
                            {totalFree > 0 ? ` (+${totalFree} free)` : ""} sold · {formatCurrency(totalRev)}
                          </span>
                        </div>
                        <StockStatementTable rows={compRows} showCompany={false} costVisible={costVisible} />
                      </div>
                    );
                  })}
                  {allSelectableCompanies.length === 0 && (
                    <div className="text-center text-sm text-muted-foreground py-6">No company sales or stock data for this period</div>
                  )}
                </div>
              ) : isMultiCompany ? (
                <MultiCompanyStatement
                  companies={selectedCompanies}
                  companyDetails={companyDetails}
                  stockStatement={stockStatement}
                  costVisible={costVisible}
                  statementRef={companyStatementRef}
                  onClear={() => setSelectedCompanies([])}
                  onOpen={(name) => setSelectedCompanies([name])}
                />
              ) : selectedCompany === "all" ? (
                <div className="flex flex-col gap-4">
                  <Input
                    type="search"
                    placeholder="Filter companies..."
                    value={companySearch}
                    onChange={(e) => setCompanySearch(e.target.value)}
                    className="max-w-sm"
                  />
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Company / Brand Name</TableHead>
                        <TableHead className="text-right">Total Quantity Sold</TableHead>
                        <TableHead className="text-right">Total Sales Revenue</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {companyDetails
                        .filter((c) => c.company.toLowerCase().includes(companySearch.toLowerCase()))
                        .map((c) => (
                          <TableRow key={c.company}>
                            <TableCell className="font-medium">{c.company}</TableCell>
                            <TableCell className="text-right font-medium">
                              {c.totalQuantity}
                              {c.totalFreeQuantity > 0 ? <span className="ml-1 text-xs text-warning">(+{c.totalFreeQuantity} free)</span> : null}
                            </TableCell>
                            <TableCell className="text-right font-semibold">{formatCurrency(c.totalRevenue)}</TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setSelectedCompanies([c.company])}
                              >
                                View Details
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      {companyDetails.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                            No company sales data for this period
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                    {companyDetails.length > 0 && (
                      <TableFooter>
                        <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                          <TableCell className="font-bold">Total</TableCell>
                          <TableCell className="text-right font-bold">
                            {companyDetails.reduce((s, c) => s + c.totalQuantity, 0)}
                            {companyDetails.reduce((s, c) => s + c.totalFreeQuantity, 0) > 0 ? (
                              <span className="ml-1 text-xs text-warning font-normal">
                                (+{companyDetails.reduce((s, c) => s + c.totalFreeQuantity, 0)} free)
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right font-bold">{formatCurrency(companyDetails.reduce((s, c) => s + c.totalRevenue, 0))}</TableCell>
                          <TableCell />
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              ) : (
                (() => {
                  const salesComp = companyDetails?.find((c) => c.company === selectedCompany);
                  const compRows = stockStatement.filter((r) => r.company === selectedCompany);
                  const activeComp = salesComp ?? {
                    company: selectedCompany,
                    totalQuantity: compRows.reduce((s, r) => s + r.issueQty, 0),
                    totalFreeQuantity: compRows.reduce((s, r) => s + r.issueFreeQty, 0),
                    totalRevenue: compRows.reduce((s, r) => s + r.issueValue, 0),
                  };
                  return (
                    <div className="flex flex-col gap-6" ref={companyStatementRef}>
                      <div className="flex items-center justify-between bg-muted/40 p-4 rounded-lg border flex-wrap gap-4">
                        <div>
                          <h3 className="font-semibold text-lg">{activeComp.company}</h3>
                          <p className="text-xs text-muted-foreground">
                            Opening, Receipt, Issue and Closing stock — quantity and value — for every product under this brand, plus stock written off (Dump).
                          </p>
                        </div>
                        <div className="flex items-center gap-6">
                          <div>
                            <span className="text-xs text-muted-foreground block">Total Revenue</span>
                            <span className="text-base font-bold text-primary">
                              {formatCurrency(activeComp.totalRevenue)}
                            </span>
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground block">Items Sold</span>
                            <span className="text-base font-bold">
                              {activeComp.totalQuantity}
                              {activeComp.totalFreeQuantity > 0 ? <span className="ml-1 text-xs font-normal text-warning">(+{activeComp.totalFreeQuantity} free)</span> : null}
                            </span>
                          </div>
                          <Button variant="outline" size="sm" onClick={() => setSelectedCompanies([])} data-pdf-hide>
                            Show All Brands
                          </Button>
                        </div>
                      </div>

                      <StockStatementTable rows={stockStatement.filter((r) => r.company === activeComp.company)} showCompany={false} costVisible={costVisible} />
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-2">
              <CardTitle className="text-base font-semibold">All Invoices</CardTitle>
              <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2 w-full sm:w-auto justify-center" loading={isExportingDetailed}>
                <FileText className="w-3.5 h-3.5" /> {isExportingDetailed ? "Exporting..." : "Detailed Export"}
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Payment Mode</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(invoices ?? []).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        <Link href={`/dashboard/sales/${row.id}/invoice`} target="_blank" className="hover:underline">
                          {row.sale_number}
                        </Link>
                      </TableCell>
                      <TableCell>{formatDate(row.sale_date)}</TableCell>
                      <TableCell>{row.customer_name || "Walk-in"}</TableCell>
                      <TableCell className="capitalize">{row.payment_mode}</TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(row.total)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end">
                          <InvoiceShareDialog
                            saleId={row.id}
                            billNo={row.sale_number}
                            customerName={row.customer_name || "Customer"}
                            customerPhone={row.customer_phone}
                            total={row.total}
                            saleDateLabel={formatDateTime(row.sale_date)}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {(invoices ?? []).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center h-24 text-muted-foreground">
                        No invoices found for this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                {(invoices ?? []).length > 0 && (
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={4} className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency((invoices ?? []).reduce((s, r) => s + r.total, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Product / Company / Area-wise sale breakdown */}
        <TabsContent value="breakdown" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-3">
              <CardTitle className="text-base">Sale Breakdown</CardTitle>
              <div className="flex items-center gap-2">
                <Select value={breakdownView} onValueChange={(v) => v && setBreakdownView(v as typeof breakdownView)}>
                  <SelectTrigger className="w-[11.25rem]">
                    <SelectValue>
                      {(v: string | null) => {
                        const labels: Record<string, string> = {
                          product: "Product-wise (Sales)",
                          company: "Company-wise (Sales)",
                          area: "Area-wise (Route)",
                          stockist: "Stockist-wise (Purchases)",
                        };
                        return v ? labels[v] : "Product-wise (Sales)";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product">Product-wise (Sales)</SelectItem>
                    <SelectItem value="company">Company-wise (Sales)</SelectItem>
                    <SelectItem value="area">Area-wise (Route)</SelectItem>
                    <SelectItem value="stockist">Stockist-wise (Purchases)</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2"
                  onClick={() =>
                    breakdownView === "stockist"
                      ? downloadRows(
                          `rxsync_breakdown_stockist_${new Date().toISOString().split("T")[0]}.csv`,
                          ["Supplier", "Purchases", "Total Spend"],
                          stockistBreakdown.map((r) => [r.name, r.count, r.total.toFixed(2)]),
                        )
                      : downloadRows(
                          `rxsync_breakdown_${breakdownView}_${new Date().toISOString().split("T")[0]}.csv`,
                          ["Name", "Quantity", "Of Which Free", "Revenue"],
                          breakdownRows.map((r) => [r.name, r.quantity, r.freeQuantity, r.revenue.toFixed(2)]),
                        )
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Export
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {breakdownView === "stockist" ? (
                stockistBreakdown.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Supplier</TableHead>
                        <TableHead className="text-right">Purchases</TableHead>
                        <TableHead className="text-right">Total Spend</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {stockistBreakdown.map((row) => (
                        <TableRow key={row.name}>
                          <TableCell className="font-medium">{row.name}</TableCell>
                          <TableCell className="text-right">{row.count}</TableCell>
                          <TableCell className="text-right font-semibold">{formatCurrency(row.total)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                        <TableCell className="font-bold">Total</TableCell>
                        <TableCell className="text-right font-bold">{stockistBreakdown.reduce((s, r) => s + r.count, 0)}</TableCell>
                        <TableCell className="text-right font-bold">{formatCurrency(stockistBreakdown.reduce((s, r) => s + r.total, 0))}</TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                ) : (
                  <div className="px-6 pb-6 text-sm text-muted-foreground">No purchases for this period.</div>
                )
              ) : breakdownRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{breakdownView === "product" ? "Product" : breakdownView === "company" ? "Company" : "Area"}</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {breakdownRows.map((row) => (
                      <TableRow key={row.name}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell className="text-right">
                          {row.quantity}
                          {row.freeQuantity > 0 ? <span className="ml-1 text-xs text-warning">(+{row.freeQuantity} free)</span> : null}
                        </TableCell>
                        <TableCell className="text-right font-semibold">{formatCurrency(row.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">
                        {breakdownRows.reduce((s, r) => s + r.quantity, 0)}
                        {breakdownRows.reduce((s, r) => s + r.freeQuantity, 0) > 0 ? (
                          <span className="ml-1 text-xs text-warning font-normal">
                            (+{breakdownRows.reduce((s, r) => s + r.freeQuantity, 0)} free)
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(breakdownRows.reduce((s, r) => s + r.revenue, 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No sales data for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>



        {/* Credit Notes: Sale returns / Purchase returns */}
        <TabsContent value="creditNotes" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">Credit Notes</CardTitle>
              <Select value={creditNoteView} onValueChange={(v) => v && setCreditNoteView(v as typeof creditNoteView)}>
                <SelectTrigger className="w-full sm:w-[14rem]">
                  <SelectValue>
                    {(v: string) => ({ sale: "Sale Return Credit Notes", purchase: "Purchase Return Credit Notes", supplier: "Return to Supplier" })[v] ?? v}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sale">Sale Return Credit Notes</SelectItem>
                  <SelectItem value="purchase">Purchase Return Credit Notes</SelectItem>
                  <SelectItem value="supplier">Return to Supplier</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {returnRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Return #</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>{creditNoteView === "sale" ? "Sale #" : creditNoteView === "supplier" ? "Supplier" : "Invoice #"}</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {returnRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">{row.returnNumber}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.returnDate)}</TableCell>
                        <TableCell>
                          {row.targetId ? (
                            <Link
                              href={
                                creditNoteView === "sale"
                                  ? `/dashboard/sales/${row.targetId}/invoice`
                                  : creditNoteView === "supplier"
                                    ? `/dashboard/suppliers/${row.targetId}`
                                    : `/dashboard/purchases/${row.targetId}/edit`
                              }
                              target="_blank"
                              className="hover:underline"
                            >
                              {row.reference}
                            </Link>
                          ) : (
                            row.reference
                          )}
                        </TableCell>
                        <TableCell className="max-w-[12.5rem] truncate text-muted-foreground">{row.reason || "—"}</TableCell>
                        <TableCell className="text-right font-semibold">{formatCurrency(row.amount)}</TableCell>
                        <TableCell className="text-right">
                          <Link
                            href={`/dashboard/credit-notes/${creditNoteView}/${row.id}`}
                            target="_blank"
                            className="inline-flex h-7 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-[0.8rem] font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                          >
                            <Printer className="w-3 h-3" /> View
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={4} className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(returnRows.reduce((s, r) => s + r.amount, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No returns recorded for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Stock Issue: adjustments */}
        <TabsContent value="stockIssue" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Stock Issue Report</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {stockIssues.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Medicine</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stockIssues.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                        <TableCell className="font-medium">{row.medicineName}</TableCell>
                        <TableCell className="capitalize">
                          {row.reason.replace("_", " ")}
                          {row.isUndone ? (
                            <Badge variant="outline" className="ml-2 normal-case">Undone</Badge>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-[12.5rem] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className={cn("text-right font-semibold", row.quantityDelta > 0 ? "text-success" : "text-destructive")}>
                          {row.quantityDelta > 0 ? "+" : ""}{row.quantityDelta}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.canUndo ? (
                            <UndoAdjustmentButton
                              adjustmentId={row.id}
                              medicineName={row.medicineName}
                              quantityDelta={row.quantityDelta}
                            />
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={4} className="font-bold">Net Change</TableCell>
                      <TableCell className={cn("text-right font-bold", stockIssues.reduce((s, r) => s + r.quantityDelta, 0) > 0 ? "text-success" : "text-destructive")}>
                        {(() => {
                          const tot = stockIssues.reduce((s, r) => s + r.quantityDelta, 0);
                          return (tot > 0 ? "+" : "") + tot;
                        })()}
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No stock adjustments for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Stock Statement: opening -> receipt -> issue -> closing, qty + value
            each, plus dump qty — mirrors a real distributor's own printed
            "Stock & Sales Analysis" report layout. One merged table (medicine
            + company together), no by-medicine/by-company toggle. */}
        <TabsContent value="stockStatement" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="text-base">Stock Statement</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  For each medicine: stock at the start of this period, what came in, what went out, and what&apos;s left now — Opening + Receipt − Issue = Closing. Opening stock is estimated from your recorded history and floors at 0. Value columns are at cost (purchase price), not MRP, except Issue Value which is what was billed. Dump Qty is stock written off as damaged, expired, or lost.
                </p>
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                <Button variant="outline" size="sm" onClick={() => downloadCSV("stockStatement")} className="h-8 gap-2 justify-center">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
                <div className="flex items-center gap-2">
                  <Switch
                    id="stockStatementTransactionOnly"
                    checked={stockStatementTransactionOnly}
                    onCheckedChange={setStockStatementTransactionOnly}
                  />
                  <Label htmlFor="stockStatementTransactionOnly" className="cursor-pointer text-xs font-medium text-muted-foreground whitespace-nowrap">
                    Transaction Only
                  </Label>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {stockStatementTransactionOnly && filteredStockStatement.length !== stockStatement.length && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredStockStatement.length} of {stockStatement.length} items — {stockStatement.length - filteredStockStatement.length} with no stock movement this period (no purchase, sale, return, adjustment, or dump) are hidden. Turn off &quot;Transaction Only&quot; to see everything.
                </p>
              )}
              <StockStatementTable rows={filteredStockStatement} costVisible={costVisible} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lowStock" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">{t("lowStockTitle")}</CardTitle>
              <Button variant="outline" size="sm" onClick={() => downloadCSV("lowStock")} className="h-8 gap-2 w-full sm:w-auto justify-center">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              {lowStock && lowStock.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("medicine")}</TableHead>
                      <TableHead>{t("stock")}</TableHead>
                      <TableHead>{t("reorderLevel")}</TableHead>
                      <TableHead>Sales pace</TableHead>
                      <TableHead>Last Stockist</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStock.map((row) => (
                      <TableRow key={row.medicine_id}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-semibold text-destructive border-destructive/30">
                            {row.total_quantity_on_hand} {row.unit_label}
                          </Badge>
                        </TableCell>
                        <TableCell>{row.reorder_level}</TableCell>
                        <TableCell>
                          {row.unitsPerWeek ? (
                            <div className="flex flex-col">
                              <span className="text-sm">
                                ~{row.unitsPerWeek} {row.unit_label}/wk
                              </span>
                              {row.daysOfStockLeft !== null ? (
                                <span
                                  className={cn(
                                    "text-xs font-medium",
                                    row.daysOfStockLeft <= 7
                                      ? "text-destructive"
                                      : row.daysOfStockLeft <= 14
                                        ? "text-warning"
                                        : "text-muted-foreground",
                                  )}
                                >
                                  {row.daysOfStockLeft} days left
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">No recent sales</span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{row.lastSupplierName ?? "—"}</TableCell>
                        <TableCell className="text-right">
                          <Link
                            href={`/dashboard/purchases/new?medicineId=${row.medicine_id}${row.lastSupplierId ? `&supplierId=${row.lastSupplierId}` : ""}`}
                            className="inline-flex h-7 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-[0.8rem] font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                          >
                            Reorder
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">{t("noLowStock")}</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expiring" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="text-base">{t("expiringTitle")}</CardTitle>
                {costVisible && expiring.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Cost value at risk (within 90 days):{" "}
                    <strong className="text-foreground">{formatCurrency(expiring.reduce((sum, r) => sum + (r.costAtRisk ?? 0), 0))}</strong>
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canReturnToSupplier && expiring.length > 0 ? (
                  <Link
                    href="/dashboard/suppliers/return"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Return to Supplier
                  </Link>
                ) : null}
                <Button variant="outline" size="sm" onClick={() => downloadCSV("expiring")} className="h-8 gap-2">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {expiring && expiring.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("medicine")}</TableHead>
                      <TableHead>{t("batchNo")}</TableHead>
                      <TableHead>{t("expiryDate")}</TableHead>
                      <TableHead>{t("quantity")}</TableHead>
                      {costVisible ? <TableHead className="text-right">Cost at risk</TableHead> : null}
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expiring.map((row) => (
                      <TableRow key={row.batch_id}>
                        <TableCell className="font-medium">{row.medicine_name}</TableCell>
                        <TableCell>{row.batch_no}</TableCell>
                        <TableCell>{formatDate(row.expiry_date)}</TableCell>
                        <TableCell>{row.quantity_on_hand}</TableCell>
                        {costVisible ? (
                          <TableCell className="text-right">{row.costAtRisk != null ? formatCurrency(row.costAtRisk) : "—"}</TableCell>
                        ) : null}
                        <TableCell>
                          {row.days_to_expiry < 0 ? (
                            <Badge variant="destructive">{t("expired")}</Badge>
                          ) : row.days_to_expiry <= 30 ? (
                            <Badge variant="destructive">in {row.days_to_expiry} days</Badge>
                          ) : (
                            <Badge variant="secondary" className="bg-amber-100 dark:bg-amber-400/15 text-warning border-amber-200 dark:border-amber-400/30 hover:bg-amber-200">
                              in {row.days_to_expiry} days
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No expiring batches found.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="scheduleH" className="mt-4 flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <MetricCard
              label="Schedule H / H1 Dispensed"
              value={scheduleHRecords.reduce((s, r) => s + r.quantity + r.freeQuantity, 0).toString() + " Units"}
              hint="Restricted antibiotics & Rx drugs"
              tone="default"
            />
            <MetricCard
              label="Total Rx Invoices"
              value={new Set(scheduleHRecords.map((r) => r.saleNumber)).size.toString()}
              hint={fromParam && toParam ? `${fromParam} to ${toParam}` : `Last ${days} days`}
              tone="default"
            />
            <MetricCard
              label="Distinct Patients"
              value={new Set(scheduleHRecords.map((r) => r.customerName)).size.toString()}
              hint="Recorded against patient entries"
              tone="default"
            />
          </div>

          <Card>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base font-semibold">Schedule H &amp; H1 Inspection Register (औषध निरीक्षक रजिस्टर)</CardTitle>
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300">
                    FDA / D.L. Compliant
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Official dispensing record for Schedule H, H1, and Rx-restricted drugs under Drugs &amp; Cosmetics Rules.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2 text-xs"
                  onClick={() =>
                    printScheduleHRegister(
                      filteredScheduleHRecords,
                      storeInfo,
                      fromParam && toParam ? `${fromParam} to ${toParam}` : `Last ${days} days`
                    )
                  }
                >
                  <Printer className="w-3.5 h-3.5" /> Print Official Register
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2 text-xs"
                  onClick={() =>
                    downloadRows(
                      `rxsync_schedule_h_register_${new Date().toISOString().slice(0, 10)}.csv`,
                      [
                        "Date",
                        "Bill No",
                        "Patient Name",
                        "Patient Phone",
                        "Patient Address",
                        "Prescriber / Doctor Info",
                        "Drug Name",
                        "Salt / Generic Composition",
                        "Company",
                        "Batch No",
                        "Expiry Date",
                        "Quantity Dispensed",
                        "Rate / Price",
                        "Line Total",
                        "Rx Note",
                      ],
                      filteredScheduleHRecords.map((r) => [
                        formatDate(r.saleDate),
                        r.saleNumber,
                        r.customerName,
                        r.customerPhone || "",
                        r.customerAddress || "",
                        r.prescriptionNote || "RMP Prescribed",
                        r.medicineName,
                        r.genericName || "",
                        r.company || "",
                        r.batchNo,
                        r.expiryDate ? formatDate(r.expiryDate) : "",
                        r.quantity + (r.freeQuantity || 0),
                        r.unitPrice.toFixed(2),
                        r.lineTotal.toFixed(2),
                        r.prescriptionNote || "",
                      ])
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Export Inspection CSV
                </Button>
              </div>
            </CardHeader>

            <div className="px-6 pb-2">
              <div className="relative max-w-sm">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search patient, doctor, drug, salt, batch..."
                  value={scheduleHSearch}
                  onChange={(e) => setScheduleHSearch(e.target.value)}
                  className="pl-9 h-9 text-xs bg-background"
                />
              </div>
            </div>

            <CardContent className="px-0">
              {filteredScheduleHRecords.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[6.25rem]">Date</TableHead>
                      <TableHead>Bill No</TableHead>
                      <TableHead>Patient Details</TableHead>
                      <TableHead>Prescriber / Rx Note</TableHead>
                      <TableHead>Medicine &amp; Salt Composition</TableHead>
                      <TableHead>Batch &amp; Expiry</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredScheduleHRecords.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDateTime(row.saleDate)}
                        </TableCell>
                        <TableCell className="font-semibold text-xs whitespace-nowrap">
                          <Link href={`/dashboard/sales/${row.saleId}/invoice`} className="hover:underline text-primary">
                            {row.saleNumber}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-xs text-foreground">{row.customerName}</div>
                          {row.customerPhone && (
                            <div className="text-[0.6875rem] text-muted-foreground">{row.customerPhone}</div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[12.5rem]">
                          {row.prescriptionNote ? (
                            <div className="text-xs bg-muted/60 rounded px-2 py-1 border border-border/60 text-foreground font-mono">
                              {row.prescriptionNote}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Rx Verified</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-xs text-foreground">{row.medicineName}</div>
                          {row.genericName && (
                            <div className="text-[0.6875rem] text-muted-foreground line-clamp-1">{row.genericName}</div>
                          )}
                          {row.company && (
                            <div className="text-[0.625rem] text-muted-foreground/80">{row.company}</div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          <div className="font-mono font-medium">{row.batchNo}</div>
                          <div className="text-[0.6875rem] text-muted-foreground">Exp: {row.expiryDate ? formatDate(row.expiryDate) : "—"}</div>
                        </TableCell>
                        <TableCell className="text-right font-bold text-xs">
                          {row.quantity}
                          {row.freeQuantity > 0 && <span className="text-[0.625rem] text-muted-foreground font-normal ml-1">+{row.freeQuantity} free</span>}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-xs whitespace-nowrap">
                          {formatCurrency(row.lineTotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={6} className="font-bold">Total Entries ({filteredScheduleHRecords.length})</TableCell>
                      <TableCell className="text-right font-bold">
                        {filteredScheduleHRecords.reduce((s, r) => s + r.quantity + r.freeQuantity, 0)}
                      </TableCell>
                      <TableCell className="text-right font-bold">
                        {formatCurrency(filteredScheduleHRecords.reduce((s, r) => s + r.lineTotal, 0))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {scheduleHSearch ? "No Schedule H / H1 records match your search." : "No Schedule H / H1 prescription drugs dispensed in this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Dedicated GST Accountant Export & Live File Preview Hub */}
        <TabsContent value="gst" className="mt-4 flex flex-col gap-6">
          {/* Top Header Card */}
          <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <FileCode className="w-5 h-5 text-primary" />
                    GST Government Return Filing &amp; Accountant Export Hub
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
                    GSTR-1 tables for the <strong className="text-foreground">gst.gov.in</strong> offline tool or your Chartered Accountant, for one exact GST filing period (not the date range above). Amounts are taken from each bill as saved, so they match your sales register to the paisa.
                  </p>
                </div>
                <Badge variant="default" className="bg-primary text-primary-foreground font-bold px-3 py-1 text-xs">
                  GST offline tool
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-3 mt-1 border-t border-primary/20">
                <span className="text-xs font-semibold text-muted-foreground">Filing period:</span>
                <div className="flex rounded-lg border border-border overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setGstPeriodType("month")}
                    className={`px-3 py-1.5 text-xs font-semibold transition-colors ${gstPeriodType === "month" ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setGstPeriodType("quarter")}
                    className={`px-3 py-1.5 text-xs font-semibold transition-colors border-l border-border ${gstPeriodType === "quarter" ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
                  >
                    Quarterly (QRMP)
                  </button>
                </div>
                {gstPeriodType === "month" ? (
                  <Input
                    type="month"
                    value={gstMonthValue}
                    onChange={(e) => e.target.value && setGstMonthValue(e.target.value)}
                    className="h-8 w-40 text-xs bg-background"
                  />
                ) : (
                  <Select value={gstQuarterValue} onValueChange={(v) => v && setGstQuarterValue(v)}>
                    <SelectTrigger className="h-8 w-44 text-xs bg-background">
                      <SelectValue>
                        {(value: string | null) => gstQuarterOptions.find((o) => o.value === value)?.label ?? value}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {gstQuarterOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <span className="text-xs text-muted-foreground">
                  Filing <strong className="text-foreground">{gstPeriodLabel()}</strong> — not sure whether this store files monthly or quarterly (QRMP)? Check the GST portal&apos;s Returns Dashboard, or ask your accountant.
                </span>
              </div>
            </CardHeader>
          </Card>

          {/* 4 Dedicated GST Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card A: complete GSTR-1 workbook (recommended) */}
            <Card className="flex flex-col justify-between p-5 border border-primary/40 shadow-xs hover:border-primary/60 transition-colors">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider">Recommended</span>
                  <Badge variant="outline" className="text-[0.625rem]">Excel · all tables</Badge>
                </div>
                <h3 className="font-bold text-base text-foreground mt-1">Complete GSTR-1 workbook</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  One Excel file with b2b, b2cs, cdnr, hsn(b2b), hsn(b2c) and docs in the GST offline tool&apos;s column order, plus a <strong className="text-foreground">Checks</strong> sheet (missing HSN codes, missing GSTIN...), a tax Summary and GSTR-3B 3.1. Your accountant imports it into the offline tool, which builds the upload JSON.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-4 border-t border-border/50 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("checks")}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Check problems
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleDownloadWorkbook}
                  disabled={isDownloadingWorkbook}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-primary text-primary-foreground cursor-pointer" loading={isDownloadingWorkbook}>
                  <Download className="w-3.5 h-3.5" />
                  {isDownloadingWorkbook ? "Preparing..." : "Download workbook"}
                </Button>
              </div>
            </Card>

            {/* Card B: GSTR-1 B2B (Business to Business) */}
            <Card className="flex flex-col justify-between p-5 border border-border/80 shadow-xs hover:border-primary/40 transition-colors">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider">Registered Buyers</span>
                  <Badge variant="outline" className="text-[0.625rem]">B2B Table</Badge>
                </div>
                <h3 className="font-bold text-base text-foreground mt-1">B2B invoices &amp; credit notes</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Bills to customers with a GSTIN (saved on the customer), one row per invoice per rate, and their returns as credit notes (CDNR). Interstate bills carry the customer&apos;s state as Place of Supply.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-4 border-t border-border/50 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("b2b")}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview B2B
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("b2b")}
                  disabled={isExportingGSTRCSV === "b2b"}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> B2B CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("cdnr")}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview CDNR
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("cdnr")}
                  disabled={isExportingGSTRCSV === "cdnr"}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CDNR CSV
                </Button>
              </div>
            </Card>

            {/* Card C: GSTR-1 B2C & HSN Summary */}
            <Card className="flex flex-col justify-between p-5 border border-border/80 shadow-xs hover:border-primary/40 transition-colors">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider">Retail Sales &amp; HSN</span>
                  <Badge variant="outline" className="text-[0.625rem]">B2C &amp; HSN</Badge>
                </div>
                <h3 className="font-bold text-base text-foreground mt-1">GSTR-1 B2C &amp; HSN Code Summary</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Rate-wise sales to walk-in customers (net of their returns) and the HSN summary, split into B2C and B2B as the portal requires since May 2025. Medicines with a missing HSN are listed under Check problems.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-4 border-t border-border/50 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("b2c")}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview B2C
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("b2c")}
                  disabled={isExportingGSTRCSV === "b2c"}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> B2C CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("hsn")}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview HSN B2C
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("hsn")}
                  disabled={isExportingGSTRCSV === "hsn"}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> HSN B2C CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("hsnb2b")}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview HSN B2B
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("hsnb2b")}
                  disabled={isExportingGSTRCSV === "hsnb2b"}
                  className="text-xs font-semibold gap-1 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> HSN B2B CSV
                </Button>
              </div>
            </Card>

            {/* Card D: GSTR-3B Tax Summary */}
            <Card className="flex flex-col justify-between p-5 border border-border/80 shadow-xs hover:border-primary/40 transition-colors">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider">Monthly Return</span>
                  <Badge variant="outline" className="text-[0.625rem]">GSTR-3B</Badge>
                </div>
                <h3 className="font-bold text-base text-foreground mt-1">GSTR-3B Monthly Tax Summary</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Consolidated monthly breakdown of taxable sales, nil-rated sales, CGST, SGST, and total output tax liability for GSTR-3B.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-4 border-t border-border/50 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("gstr3b")}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview GSTR-3B
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("gstr3b")}
                  disabled={isExportingGSTRCSV === "gstr3b"}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isExportingGSTRCSV === "gstr3b" ? "Exporting..." : "Download CSV"}
                </Button>
              </div>
            </Card>

            {/* Card E: Documents Issued Summary (Table 13) */}
            <Card className="flex flex-col justify-between p-5 border border-border/80 shadow-xs hover:border-primary/40 transition-colors">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider">Table 13</span>
                  <Badge variant="outline" className="text-[0.625rem]">Documents Issued</Badge>
                </div>
                <h3 className="font-bold text-base text-foreground mt-1">Documents Issued Summary</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Invoices and credit notes issued in this period in the table 13 format: first and last number, total issued (cancelled bills included) and how many were cancelled.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-4 border-t border-border/50 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreviewGSTR("docissue")}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportGSTRCSV("docissue")}
                  disabled={isExportingGSTRCSV === "docissue"}
                  className="flex-1 text-xs font-semibold gap-1.5 h-9 bg-background hover:bg-muted cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isExportingGSTRCSV === "docissue" ? "Exporting..." : "Download CSV"}
                </Button>
              </div>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* GST File Live Preview Dialog */}
      <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="!w-[92vw] !max-w-6xl max-h-[90vh] flex flex-col gap-4 overflow-hidden rounded-2xl sm:rounded-3xl p-4 sm:p-6 bg-card border border-border/80 shadow-2xl">
          <DialogHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 pr-6">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
                  <FileCode className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-sm sm:text-base font-bold">{previewTitle}</DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    Live document preview for filing period: {gstPeriodLabel()}
                  </DialogDescription>
                </div>
              </div>
              <Badge variant="outline" className="text-[0.625rem] sm:text-xs font-semibold uppercase w-fit">
                CSV Format
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto min-h-[18.75rem] max-h-[55vh] rounded-2xl border border-border/80 bg-card p-1 shadow-inner">
            {isPreviewLoading ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3 text-muted-foreground">
                <Clock className="w-7 h-7 animate-spin text-primary" />
                <span className="text-xs font-semibold tracking-wide">Generating live document preview...</span>
              </div>
            ) : parsedPreviewCSV.headers.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-border/60 bg-card max-h-[50vh]">
                <Table className="w-full min-w-[43.75rem] text-xs">
                  <TableHeader className="sticky top-0 z-10 bg-muted/90 backdrop-blur">
                    <TableRow className="hover:bg-muted/90 border-b border-border">
                      {parsedPreviewCSV.headers.map((header, idx) => (
                        <TableHead key={idx} className="text-[0.6875rem] font-bold uppercase tracking-wider text-foreground whitespace-nowrap px-3.5 py-2.5">
                          {header}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsedPreviewCSV.rows.map((row, rIdx) => (
                      <TableRow key={rIdx} className="hover:bg-primary/5 transition-colors border-b border-border/40">
                        {row.map((cell, cIdx) => (
                          <TableCell key={cIdx} className="whitespace-nowrap px-3.5 py-2 font-medium text-foreground">
                            {cell}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                    {parsedPreviewCSV.rows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={parsedPreviewCSV.headers.length} className="text-center py-10 text-xs text-muted-foreground">
                          No tax records found for this period.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <pre className="text-xs font-mono bg-zinc-950 text-zinc-200 p-4 sm:p-5 rounded-xl overflow-x-auto leading-relaxed whitespace-pre selection:bg-primary selection:text-white border border-zinc-800">
                {typeof previewData === "string" ? previewData : JSON.stringify(previewData, null, 2)}
              </pre>
            )}
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t pt-3">
            <Button variant="outline" size="sm" onClick={handleCopyPreviewData} disabled={isPreviewLoading || !previewData} className="gap-2 text-xs h-9 justify-center">
              {isCopied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
              {isCopied ? "Copied!" : "Copy Raw Data"}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="default"
                size="sm"
                className="gap-2 text-xs font-semibold bg-primary text-primary-foreground h-9 w-full sm:w-auto justify-center cursor-pointer"
                disabled={isPreviewLoading || !previewData}
                onClick={() => {
                  if (previewType) handleExportGSTRCSV(previewType);
                }}
              >
                <Download className="w-3.5 h-3.5" />
                Download File
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
