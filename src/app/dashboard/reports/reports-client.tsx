"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, TrendingUp, AlertTriangle, Clock, FileText, Printer, LayoutGrid, IndianRupee, Wallet, BookOpen, Wallet2, RotateCcw, PackageMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MetricCard } from "@/components/metric-card";
import { SalesTrendChart } from "@/components/sales-trend-chart";
import { getDetailedSalesCSV } from "@/lib/actions/reports";
import { toast } from "sonner";
import Link from "next/link";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";

type SalesData = { date: string; label: string; total: number }[];
type LowStockData = {
  medicine_id: number;
  name: string;
  unit_label: string;
  reorder_level: number;
  total_quantity_on_hand: number;
  lastSupplierId: number | null;
  lastSupplierName: string | null;
}[];
type ExpiringData = { batch_id: number; medicine_name: string; batch_no: string; expiry_date: string; quantity_on_hand: number; days_to_expiry: number }[];
type BreakdownRow = { name: string; quantity: number; revenue: number };
type StockistRow = { name: string; count: number; total: number };
type ProfitRow = { period: string; profit: number };
type LedgerRow = { id: number; partyName: string; type: string; amount: number; note: string | null; createdAt: string };
type ReturnRow = { id: number; returnNumber: string; returnDate: string; amount: number; reason: string | null; reference: string };
type StockIssueRow = { id: number; medicineName: string; quantityDelta: number; reason: string; note: string | null; createdAt: string };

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
  grossProfit,
  outstandingCustomers,
  outstandingSuppliers,
  partyLedger,
  stockistLedger,
  partyPayments,
  stockistPayments,
  creditNotes,
  stockIssues,
}: {
  days: number;
  salesData: SalesData;
  totalSales: number;
  totalOrders: number;
  lowStock: LowStockData;
  expiring: ExpiringData;
  invoices?: {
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
  grossProfit: { total: number; daily: ProfitRow[]; monthly: ProfitRow[]; yearly: ProfitRow[] };
  outstandingCustomers: { id: number; name: string; credit_balance: number }[];
  outstandingSuppliers: { id: number; name: string; payable_balance: number }[];
  partyLedger: LedgerRow[];
  stockistLedger: LedgerRow[];
  partyPayments: LedgerRow[];
  stockistPayments: LedgerRow[];
  creditNotes: { saleReturns: ReturnRow[]; purchaseReturns: ReturnRow[] };
  stockIssues: StockIssueRow[];
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isExportingDetailed, setIsExportingDetailed] = useState(false);
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area" | "stockist">("product");
  const [profitView, setProfitView] = useState<"daily" | "monthly" | "yearly">("daily");
  const [outstandingView, setOutstandingView] = useState<"party" | "stockist">("party");
  const [ledgerView, setLedgerView] = useState<"party" | "stockist">("party");
  const [paymentsView, setPaymentsView] = useState<"party" | "stockist">("party");
  const [creditNoteView, setCreditNoteView] = useState<"sale" | "purchase">("sale");

  const handleDaysChange = (val: string | null) => {
    if (!val) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("days", val);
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

  const downloadCSV = (type: "sales" | "lowStock" | "expiring") => {
    let csvContent = "data:text/csv;charset=utf-8,";

    if (type === "sales") {
      csvContent += "Date,Total Sales\n";
      salesData.forEach((row) => {
        csvContent += `"${formatDate(row.date)}","${row.total}"\n`;
      });
    } else if (type === "lowStock") {
      csvContent += "Medicine,Stock,Reorder Level,Last Stockist\n";
      lowStock.forEach((row) => {
        csvContent += `"${row.name}","${row.total_quantity_on_hand} ${row.unit_label}","${row.reorder_level}","${row.lastSupplierName ?? ""}"\n`;
      });
    } else if (type === "expiring") {
      csvContent += "Medicine,Batch No,Expiry Date,Quantity,Days to Expiry\n";
      expiring.forEach((row) => {
        csvContent += `"${row.medicine_name}","${row.batch_no}","${formatDate(row.expiry_date)}","${row.quantity_on_hand}","${row.days_to_expiry}"\n`;
      });
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `rxsync_report_${type}_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const breakdownRows =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : breakdownView === "area" ? areaBreakdown : [];
  const profitRows = profitView === "daily" ? grossProfit.daily : profitView === "monthly" ? grossProfit.monthly : grossProfit.yearly;
  const outstandingRows = outstandingView === "party" ? outstandingCustomers : outstandingSuppliers;
  const ledgerRows = ledgerView === "party" ? partyLedger : stockistLedger;
  const paymentRows = paymentsView === "party" ? partyPayments : stockistPayments;
  const returnRows = creditNoteView === "sale" ? creditNotes.saleReturns : creditNotes.purchaseReturns;
  const totalOutstandingParty = outstandingCustomers.reduce((s, c) => s + c.credit_balance, 0);
  const totalOutstandingStockist = outstandingSuppliers.reduce((s, sup) => s + sup.payable_balance, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{t("title")}</h2>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground font-medium">Date Range:</span>
          <Select value={days.toString()} onValueChange={handleDaysChange}>
            <SelectTrigger className="w-[140px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 Days</SelectItem>
              <SelectItem value="15">Last 15 Days</SelectItem>
              <SelectItem value="30">Last 30 Days</SelectItem>
              <SelectItem value="90">Last 90 Days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total Sales" value={formatCurrency(totalSales)} hint={`Last ${days} days`} />
        <MetricCard label="Total Orders" value={totalOrders.toString()} hint={`Last ${days} days`} />
        <MetricCard label="Low Stock Items" value={lowStock.length.toString()} hint="Needs reorder" tone={lowStock.length > 0 ? "warning" : "default"} />
        <MetricCard label="Expiring Batches" value={expiring.length.toString()} hint="Within 90 days" tone={expiring.length > 0 ? "warning" : "default"} />
      </div>

      <Tabs defaultValue="sales">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="sales" className="flex items-center gap-2"><TrendingUp className="w-4 h-4" /> {t("dailySales")}</TabsTrigger>
          <TabsTrigger value="invoices" className="flex items-center gap-2"><FileText className="w-4 h-4" /> All Invoices</TabsTrigger>
          <TabsTrigger value="breakdown" className="flex items-center gap-2"><LayoutGrid className="w-4 h-4" /> Breakdown</TabsTrigger>
          <TabsTrigger value="profit" className="flex items-center gap-2"><IndianRupee className="w-4 h-4" /> Gross Profit</TabsTrigger>
          <TabsTrigger value="outstanding" className="flex items-center gap-2"><Wallet className="w-4 h-4" /> Outstanding</TabsTrigger>
          <TabsTrigger value="ledger" className="flex items-center gap-2"><BookOpen className="w-4 h-4" /> Ledger</TabsTrigger>
          <TabsTrigger value="payments" className="flex items-center gap-2"><Wallet2 className="w-4 h-4" /> Payments</TabsTrigger>
          <TabsTrigger value="creditNotes" className="flex items-center gap-2"><RotateCcw className="w-4 h-4" /> Credit Notes</TabsTrigger>
          <TabsTrigger value="stockIssue" className="flex items-center gap-2"><PackageMinus className="w-4 h-4" /> Stock Issue</TabsTrigger>
          <TabsTrigger value="lowStock" className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {t("lowStock")}</TabsTrigger>
          <TabsTrigger value="expiring" className="flex items-center gap-2"><Clock className="w-4 h-4" /> {t("expiring")}</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-semibold">Sales Trend</CardTitle>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => downloadCSV("sales")} className="h-8 gap-2">
                  <Download className="w-3.5 h-3.5" /> Export Summary
                </Button>
                <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2">
                  <FileText className="w-3.5 h-3.5" /> {isExportingDetailed ? "Exporting..." : "Detailed Export"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <SalesTrendChart data={salesData} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Daily Sales Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("date")}</TableHead>
                    <TableHead className="text-right">{t("total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesData.map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="font-medium">{formatDate(row.date)}</TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(row.total)}</TableCell>
                    </TableRow>
                  ))}
                  {salesData.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center text-muted-foreground py-6">No sales data for this period</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-semibold">All Invoices</CardTitle>
              <Button variant="default" size="sm" onClick={handleDetailedExport} disabled={isExportingDetailed} className="h-8 gap-2">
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
                      <TableCell className="font-medium">{row.sale_number}</TableCell>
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
                          ["Name", "Quantity", "Revenue"],
                          breakdownRows.map((r) => [r.name, r.quantity, r.revenue.toFixed(2)]),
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
                        <TableCell className="text-right">{row.quantity}</TableCell>
                        <TableCell className="text-right font-semibold">{formatCurrency(row.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No sales data for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Gross Profit */}
        <TabsContent value="profit" className="mt-4 flex flex-col gap-4">
          <MetricCard label="Gross Profit (period)" value={formatCurrency(grossProfit.total)} hint="Revenue (excl. GST) minus estimated cost of goods sold" />
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Gross Profit</CardTitle>
              <Select value={profitView} onValueChange={(v) => v && setProfitView(v as typeof profitView)}>
                <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {profitRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Period</TableHead>
                      <TableHead className="text-right">Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {profitRows.map((row) => (
                      <TableRow key={row.period}>
                        <TableCell className="font-medium">{row.period}</TableCell>
                        <TableCell className={cn("text-right font-semibold", row.profit < 0 ? "text-destructive" : "")}>
                          {formatCurrency(row.profit)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No sales data for this period.</div>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground px-1">
            Estimated using each batch&apos;s current purchase price as cost basis — not a true FEFO
            historical cost, but a close approximation at pilot scale.
          </p>
        </TabsContent>

        {/* Outstanding: Party-wise (Udhaar) / Stockist-wise (payable) */}
        <TabsContent value="outstanding" className="mt-4 flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MetricCard label="Outstanding from customers" value={formatCurrency(totalOutstandingParty)} tone="warning" hint={`${outstandingCustomers.length} customers`} />
            <MetricCard label="Outstanding to stockists" value={formatCurrency(totalOutstandingStockist)} tone="warning" hint={`${outstandingSuppliers.length} suppliers`} />
          </div>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Outstanding Report</CardTitle>
              <Select value={outstandingView} onValueChange={(v) => v && setOutstandingView(v as typeof outstandingView)}>
                <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">Party-wise</SelectItem>
                  <SelectItem value="stockist">Stockist-wise</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {outstandingRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead className="text-right">Outstanding</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {outstandingView === "party"
                      ? outstandingCustomers.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell className="font-medium">
                              <Link href={`/dashboard/customers/${c.id}`} className="hover:underline">{c.name}</Link>
                            </TableCell>
                            <TableCell className="text-right font-semibold text-warning">{formatCurrency(c.credit_balance)}</TableCell>
                          </TableRow>
                        ))
                      : outstandingSuppliers.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell className="font-medium">
                              <Link href={`/dashboard/suppliers/${s.id}`} className="hover:underline">{s.name}</Link>
                            </TableCell>
                            <TableCell className="text-right font-semibold text-warning">{formatCurrency(s.payable_balance)}</TableCell>
                          </TableRow>
                        ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">Nothing outstanding.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Ledger: Party-wise / Stockist-wise, consolidated across all accounts */}
        <TabsContent value="ledger" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Ledger Report</CardTitle>
              <Select value={ledgerView} onValueChange={(v) => v && setLedgerView(v as typeof ledgerView)}>
                <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">Party-wise</SelectItem>
                  <SelectItem value="stockist">Stockist-wise</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {ledgerRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledgerRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                        <TableCell className="font-medium">{row.partyName}</TableCell>
                        <TableCell className="capitalize">{row.type.replace("_", " ")}</TableCell>
                        <TableCell className="max-w-[240px] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className={cn("text-right font-semibold", row.amount > 0 ? "text-warning" : "text-success")}>
                          {row.amount > 0 ? "+" : "−"}{formatCurrency(Math.abs(row.amount))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No ledger activity for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Payments received (party) / paid (stockist) */}
        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Payments</CardTitle>
              <Select value={paymentsView} onValueChange={(v) => v && setPaymentsView(v as typeof paymentsView)}>
                <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">Party payments received</SelectItem>
                  <SelectItem value="stockist">Stockist payments made</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {paymentRows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paymentRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                        <TableCell className="font-medium">{row.partyName}</TableCell>
                        <TableCell className="max-w-[240px] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className="text-right font-semibold">{formatCurrency(Math.abs(row.amount))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No payments recorded for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Credit Notes: Sale returns / Purchase returns */}
        <TabsContent value="creditNotes" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Credit Notes</CardTitle>
              <Select value={creditNoteView} onValueChange={(v) => v && setCreditNoteView(v as typeof creditNoteView)}>
                <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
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
                        <TableCell>{row.reference}</TableCell>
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
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No stock adjustments for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lowStock" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t("lowStockTitle")}</CardTitle>
              <Button variant="outline" size="sm" onClick={() => downloadCSV("lowStock")} className="h-8 gap-2">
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
      </Tabs>
    </div>
  );
}
