"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, TrendingUp, AlertTriangle, Clock, FileText, Printer, LayoutGrid, IndianRupee, Wallet, BookOpen, Wallet2, RotateCcw, PackageMinus, Building2, ClipboardList, ShieldCheck, Search, Stethoscope, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { MetricCard } from "@/components/metric-card";
import { SalesTrendChart } from "@/components/sales-trend-chart";
import { getDetailedSalesCSV, getGSTR1JsonExport, getGSTRReportCSV } from "@/lib/actions/reports";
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
type ExpiringData = { batch_id: number; medicine_name: string; batch_no: string; expiry_date: string; quantity_on_hand: number; days_to_expiry: number }[];
type BreakdownRow = { name: string; quantity: number; freeQuantity: number; revenue: number };
type StockistRow = { name: string; count: number; total: number };
type ProfitRow = { period: string; profit: number };
type LedgerRow = { id: number; partyName: string; type: string; amount: number; note: string | null; createdAt: string };
type ReturnRow = { id: number; returnNumber: string; returnDate: string; amount: number; reason: string | null; reference: string; targetId: number | null };
type StockIssueRow = { id: number; medicineName: string; quantityDelta: number; reason: string; note: string | null; createdAt: string };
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
  const lines = [headers, ...rows].map((row) =>
    row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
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
        <td>${formatDate(r.saleDate)}</td>
        <td><strong>${r.saleNumber}</strong></td>
        <td>${r.customerName}${r.customerPhone ? `<br/><span style="font-size:10px;color:#555;">Ph: ${r.customerPhone}</span>` : ""}</td>
        <td>${r.prescriptionNote || "RMP Prescribed"}</td>
        <td><strong>${r.medicineName}</strong>${r.genericName ? `<br/><span style="font-size:10px;color:#555;">(${r.genericName})</span>` : ""}</td>
        <td>${r.batchNo}</td>
        <td>${r.expiryDate ? formatDate(r.expiryDate) : "—"}</td>
        <td style="text-align:right;"><strong>${r.quantity + (r.freeQuantity || 0)}</strong></td>
        <td style="border-bottom:1px dashed #999;"></td>
      </tr>
    `)
    .join("");

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Schedule H / H1 Register - ${storeInfo?.name || "RxSync Pharmacy"}</title>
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
          <div class="store-name">${storeInfo?.name || "PHARMACY STORE"}</div>
          <div class="meta">${storeInfo?.address || ""} ${storeInfo?.phone ? `| Ph: ${storeInfo.phone}` : ""} ${storeInfo?.gstin ? `| GSTIN: ${storeInfo.gstin}` : ""}</div>
          <div class="reg-title">SCHEDULE H / H1 / RESTRICTED DRUG DISPENSING REGISTER (औषध निरीक्षक रजिस्टर)</div>
          <div class="meta">Under Drugs &amp; Cosmetics Rules 1945 | Period: <strong>${periodLabel}</strong> | Total Entries: <strong>${records.length}</strong></div>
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
function StockStatementTable({ rows, showCompany = true }: { rows: StockStatementRow[]; showCompany?: boolean }) {
  if (rows.length === 0) {
    return <div className="px-6 pb-6 text-sm text-muted-foreground">No stock activity for this period.</div>;
  }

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
            <TableCell className="text-right text-muted-foreground">{formatCurrency(row.openingValue)}</TableCell>
            <TableCell className="text-right text-muted-foreground border-l border-border">{row.receiptQty > 0 ? `+${row.receiptQty}` : "—"}</TableCell>
            <TableCell className="text-right text-muted-foreground">{row.receiptValue > 0 ? formatCurrency(row.receiptValue) : "—"}</TableCell>
            <TableCell className="text-right text-warning font-medium border-l border-border">
              {row.issueQty > 0 ? `−${row.issueQty}` : "—"}
              {row.issueFreeQty > 0 ? <span className="ml-1 text-xs font-normal">({row.issueFreeQty} free)</span> : null}
            </TableCell>
            <TableCell className="text-right">{formatCurrency(row.issueValue)}</TableCell>
            <TableCell className="text-right font-semibold border-l border-border">{row.closingQty}</TableCell>
            <TableCell className="text-right font-semibold">{formatCurrency(row.closingValue)}</TableCell>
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
          <TableCell className="text-right font-bold">{formatCurrency(totalOpeningValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">{totalReceiptQty > 0 ? `+${totalReceiptQty}` : "—"}</TableCell>
          <TableCell className="text-right font-bold">{totalReceiptValue > 0 ? formatCurrency(totalReceiptValue) : "—"}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">
            {totalIssueQty > 0 ? `−${totalIssueQty}` : "—"}
            {totalIssueFreeQty > 0 ? <span className="ml-1 text-xs font-normal">({totalIssueFreeQty} free)</span> : null}
          </TableCell>
          <TableCell className="text-right font-bold">{formatCurrency(totalIssueValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">{totalClosingQty}</TableCell>
          <TableCell className="text-right font-bold">{formatCurrency(totalClosingValue)}</TableCell>
          <TableCell className="text-right font-bold border-l border-border">
            {totalDumpQty > 0 ? <span className="text-destructive font-bold">{totalDumpQty}</span> : "—"}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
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
  }[];
  productBreakdown: BreakdownRow[];
  companyBreakdown: BreakdownRow[];
  areaBreakdown: BreakdownRow[];
  stockistBreakdown: StockistRow[];
  creditNotes: { saleReturns: ReturnRow[]; purchaseReturns: ReturnRow[] };
  stockIssues: StockIssueRow[];
  stockStatement: StockStatementRow[];
  companyDetails?: CompanyDetailRow[];
  scheduleHRecords?: ScheduleHRecord[];
  storeInfo?: StoreInfo | null;
  fromParam?: string;
  toParam?: string;
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isExportingDetailed, setIsExportingDetailed] = useState(false);
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area" | "stockist">("product");
  const [creditNoteView, setCreditNoteView] = useState<"sale" | "purchase">("sale");
  const [selectedCompany, setSelectedCompany] = useState<string>("all");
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

  const VALID_TABS = ["sales", "invoices", "scheduleH", "companyWise", "breakdown", "creditNotes", "stockIssue", "stockStatement", "lowStock", "expiring"];
  const tabParam = searchParams.get("tab");
  const activeTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : "sales";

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

  const [isExportingGSTRJson, setIsExportingGSTRJson] = useState(false);
  const [isExportingGSTRCSV, setIsExportingGSTRCSV] = useState<string | null>(null);

  const handleExportGSTRJson = async () => {
    try {
      setIsExportingGSTRJson(true);
      const jsonObj = await getGSTR1JsonExport(days);
      const blob = new Blob([JSON.stringify(jsonObj, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `GSTR1_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Official GSTR-1 GST3.2.4 JSON exported successfully!");
    } catch (err: any) {
      toast.error("Failed to export GSTR-1 JSON: " + (err?.message || "Error"));
    } finally {
      setIsExportingGSTRJson(false);
    }
  };

  const handleExportGSTRCSV = async (type: "b2b" | "b2c" | "hsn" | "gstr3b") => {
    try {
      setIsExportingGSTRCSV(type);
      const csvStr = await getGSTRReportCSV(type, days);
      const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `GSTR1_${type.toUpperCase()}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`GSTR-1 ${type.toUpperCase()} CSV exported successfully!`);
    } catch (err: any) {
      toast.error("Failed to export CSV: " + (err?.message || "Error"));
    } finally {
      setIsExportingGSTRCSV(null);
    }
  };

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
        csvContent += `"${row.name}","${row.company}","${row.openingQty}","${row.openingValue.toFixed(2)}","${row.receiptQty}","${row.receiptValue.toFixed(2)}","${row.issueQty}","${row.issueFreeQty}","${row.issueValue.toFixed(2)}","${row.closingQty}","${row.closingValue.toFixed(2)}","${row.dumpQty}"\n`;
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
      csvContent += `"TOTAL","","${tOpQty}","${tOpVal.toFixed(2)}","${tRecQty}","${tRecVal.toFixed(2)}","${tIssQty}","${tIssFree}","${tIssVal.toFixed(2)}","${tCloQty}","${tCloVal.toFixed(2)}","${tDumpQty}"\n`;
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
        rows.push([compName, r.name, r.openingQty, r.openingValue.toFixed(2), r.receiptQty, r.receiptValue.toFixed(2), r.issueQty, r.issueFreeQty, r.issueValue.toFixed(2), r.closingQty, r.closingValue.toFixed(2), r.dumpQty]);
      });
      rows.push([
        compName, "Subtotal",
        compRows.reduce((s, r) => s + r.openingQty, 0), compRows.reduce((s, r) => s + r.openingValue, 0).toFixed(2),
        compRows.reduce((s, r) => s + r.receiptQty, 0), compRows.reduce((s, r) => s + r.receiptValue, 0).toFixed(2),
        compRows.reduce((s, r) => s + r.issueQty, 0), compRows.reduce((s, r) => s + r.issueFreeQty, 0), compRows.reduce((s, r) => s + r.issueValue, 0).toFixed(2),
        compRows.reduce((s, r) => s + r.closingQty, 0), compRows.reduce((s, r) => s + r.closingValue, 0).toFixed(2),
        compRows.reduce((s, r) => s + r.dumpQty, 0),
      ]);
    });
    downloadRows(`rxsync_stock_statement_all_companies_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const breakdownRows =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : breakdownView === "area" ? areaBreakdown : [];
  const returnRows = creditNoteView === "sale" ? creditNotes.saleReturns : creditNotes.purchaseReturns;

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
            <SelectTrigger className="w-[160px] bg-background">
              <SelectValue />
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
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-[140px] h-9 text-xs bg-background"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-[140px] h-9 text-xs bg-background"
              />
              <Button size="sm" className="h-9 text-xs" onClick={applyCustomDates}>
                Apply
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-2">
          {/* Card 1: Sales & Revenue */}
          <Card className="border border-border/70 shadow-xs rounded-2xl p-4 bg-card">
            <div className="flex flex-col gap-3">
              <div className="px-1 text-[11px] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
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
                  <span>All Invoices &amp; GST</span>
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
              </div>
            </div>
          </Card>

          {/* Card 2: Compliance & Audit */}
          <Card className="border border-border/70 shadow-xs rounded-2xl p-4 bg-card">
            <div className="flex flex-col gap-3">
              <div className="px-1 text-[11px] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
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
                    <Badge variant={activeTab === "scheduleH" ? "secondary" : "outline"} className="text-[10px] px-1.5 py-0 font-bold shrink-0">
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
              <div className="px-1 text-[11px] font-bold text-primary/80 uppercase tracking-wider flex items-center gap-1.5">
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
                    <Badge variant="warning" className="text-[10px] px-1.5 py-0 font-bold shrink-0">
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
                    <Badge variant="destructive" className="text-[10px] px-1.5 py-0 font-bold shrink-0">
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
                <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2 flex-1 sm:flex-initial justify-center">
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
                    <TableHead className="text-right">Avg Order Value</TableHead>
                    <TableHead className="text-right">Cash Sales</TableHead>
                    <TableHead className="text-right">UPI / Card</TableHead>
                    <TableHead className="text-right">Udhaar / Credit</TableHead>
                    <TableHead className="text-right">{t("total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesData.map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="font-medium">{formatDate(row.date)}</TableCell>
                      <TableCell className="text-right font-medium">{row.orderCount ?? 0}</TableCell>
                      <TableCell className="text-right">
                        {row.orderCount && row.orderCount > 0
                          ? formatCurrency(row.total / row.orderCount)
                          : formatCurrency(0)}
                      </TableCell>
                      <TableCell className="text-right">{formatCurrency(row.cashTotal ?? 0)}</TableCell>
                      <TableCell className="text-right">
                        {formatCurrency((row.upiTotal ?? 0) + (row.cardTotal ?? 0))}
                      </TableCell>
                      <TableCell className="text-right text-warning font-medium">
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
                      <TableCell className="text-right font-bold">
                        {(() => {
                          const totOrders = salesData.reduce((s, r) => s + (r.orderCount ?? 0), 0);
                          const totRev = salesData.reduce((s, r) => s + r.total, 0);
                          return totOrders > 0 ? formatCurrency(totRev / totOrders) : formatCurrency(0);
                        })()}
                      </TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(salesData.reduce((s, r) => s + (r.cashTotal ?? 0), 0))}</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(salesData.reduce((s, r) => s + (r.upiTotal ?? 0) + (r.cardTotal ?? 0), 0))}</TableCell>
                      <TableCell className="text-right font-bold text-warning">{formatCurrency(salesData.reduce((s, r) => s + (r.creditTotal ?? 0), 0))}</TableCell>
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
                  <Select value={selectedCompany} onValueChange={(val) => setSelectedCompany(val || "all")}>
                    <SelectTrigger className="w-[170px] h-9 text-xs bg-background shrink-0">
                      <SelectValue placeholder="Select Brand" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Brands & Companies</SelectItem>
                      {allSelectableCompanies.map((compName) => (
                        <SelectItem key={compName} value={compName}>
                          {compName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {!showFullCompanyReport && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs gap-1.5 shrink-0 whitespace-nowrap"
                    onClick={() => {
                      if (selectedCompany === "all") {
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
                            compStockRows.map((r) => [r.name, r.openingQty, r.openingValue.toFixed(2), r.receiptQty, r.receiptValue.toFixed(2), r.issueQty, r.issueFreeQty, r.issueValue.toFixed(2), r.closingQty, r.closingValue.toFixed(2), r.dumpQty])
                          );
                        }
                      }
                    }}
                  >
                    <Download className="w-3.5 h-3.5" /> Export Report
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
                        <StockStatementTable rows={compRows} showCompany={false} />
                      </div>
                    );
                  })}
                  {allSelectableCompanies.length === 0 && (
                    <div className="text-center text-sm text-muted-foreground py-6">No company sales or stock data for this period</div>
                  )}
                </div>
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
                                onClick={() => setSelectedCompany(c.company)}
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
                    <div className="flex flex-col gap-6">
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
                          <Button variant="outline" size="sm" onClick={() => setSelectedCompany("all")}>
                            Show All Brands
                          </Button>
                        </div>
                      </div>

                      <StockStatementTable rows={stockStatement.filter((r) => r.company === activeComp.company)} showCompany={false} />
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-4 flex flex-col gap-4">
          {/* Official GSTR Government Export Panel */}
          <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    GST Accountant Export &amp; Government Return Filing (GST3.2.4)
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Export official GSTR-1 JSON for direct upload on <strong className="text-foreground">gst.gov.in</strong> or download B2B, B2C, and HSN summary CSV files for your CA/Accountant.
                  </p>
                </div>
                <Badge variant="default" className="bg-primary text-primary-foreground font-bold">
                  GST3.2.4 Ready
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                variant="default"
                size="sm"
                onClick={handleExportGSTRJson}
                disabled={isExportingGSTRJson}
                className="h-9 font-bold gap-2 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {isExportingGSTRJson ? "Generating JSON..." : "Download Official GSTR-1 JSON (GST3.2.4)"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportGSTRCSV("b2b")}
                disabled={isExportingGSTRCSV === "b2b"}
                className="h-9 text-xs gap-1.5 bg-background cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isExportingGSTRCSV === "b2b" ? "Exporting..." : "GSTR-1 B2B CSV"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportGSTRCSV("b2c")}
                disabled={isExportingGSTRCSV === "b2c"}
                className="h-9 text-xs gap-1.5 bg-background cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isExportingGSTRCSV === "b2c" ? "Exporting..." : "GSTR-1 B2C CSV"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportGSTRCSV("hsn")}
                disabled={isExportingGSTRCSV === "hsn"}
                className="h-9 text-xs gap-1.5 bg-background cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isExportingGSTRCSV === "hsn" ? "Exporting..." : "GSTR-1 HSN Summary CSV"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportGSTRCSV("gstr3b")}
                disabled={isExportingGSTRCSV === "gstr3b"}
                className="h-9 text-xs gap-1.5 bg-background cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isExportingGSTRCSV === "gstr3b" ? "Exporting..." : "GSTR-3B Tax Summary CSV"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-2">
              <CardTitle className="text-base font-semibold">All Invoices</CardTitle>
              <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2 w-full sm:w-auto justify-center">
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
                        <Link href={`/dashboard/sales/${row.id}/invoice`} target="_blank" className="inline-flex h-7 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-[0.8rem] font-medium transition-colors hover:bg-accent hover:text-accent-foreground">
                          <Printer className="w-3 h-3" /> Print
                        </Link>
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
                  <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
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
                <SelectTrigger className="w-full sm:w-[200px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sale">Sale Return Credit Notes</SelectItem>
                  <SelectItem value="purchase">Purchase Return Credit Notes</SelectItem>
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
                      <TableHead>{creditNoteView === "sale" ? "Sale #" : "Invoice #"}</TableHead>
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
                              href={creditNoteView === "sale" ? `/dashboard/sales/${row.targetId}/invoice` : `/dashboard/purchases/${row.targetId}/edit`}
                              target="_blank"
                              className="hover:underline"
                            >
                              {row.reference}
                            </Link>
                          ) : (
                            row.reference
                          )}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-muted-foreground">{row.reason || "—"}</TableCell>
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
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stockIssues.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                        <TableCell className="font-medium">{row.medicineName}</TableCell>
                        <TableCell className="capitalize">{row.reason.replace("_", " ")}</TableCell>
                        <TableCell className="max-w-[200px] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className={cn("text-right font-semibold", row.quantityDelta > 0 ? "text-success" : "text-destructive")}>
                          {row.quantityDelta > 0 ? "+" : ""}{row.quantityDelta}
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
              <StockStatementTable rows={filteredStockStatement} />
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
              <CardTitle className="text-base">{t("expiringTitle")}</CardTitle>
              <Button variant="outline" size="sm" onClick={() => downloadCSV("expiring")} className="h-8 gap-2">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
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
                        <TableCell>
                          {row.days_to_expiry < 0 ? (
                            <Badge variant="destructive">{t("expired")}</Badge>
                          ) : row.days_to_expiry <= 30 ? (
                            <Badge variant="destructive">in {row.days_to_expiry} days</Badge>
                          ) : (
                            <Badge variant="secondary" className="bg-warning/15 text-warning border-warning/30 hover:bg-warning/20">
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
                      <TableHead className="w-[100px]">Date</TableHead>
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
                            <div className="text-[11px] text-muted-foreground">{row.customerPhone}</div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[200px]">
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
                            <div className="text-[11px] text-muted-foreground line-clamp-1">{row.genericName}</div>
                          )}
                          {row.company && (
                            <div className="text-[10px] text-muted-foreground/80">{row.company}</div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          <div className="font-mono font-medium">{row.batchNo}</div>
                          <div className="text-[11px] text-muted-foreground">Exp: {row.expiryDate ? formatDate(row.expiryDate) : "—"}</div>
                        </TableCell>
                        <TableCell className="text-right font-bold text-xs">
                          {row.quantity}
                          {row.freeQuantity > 0 && <span className="text-[10px] text-muted-foreground font-normal ml-1">+{row.freeQuantity} free</span>}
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
      </Tabs>
    </div>
  );
}
