"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Users, Truck, ReceiptText, Search, Pencil } from "lucide-react";
import { EditSalePaymentDialog } from "./edit-sale-payment-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MetricCard } from "@/components/metric-card";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";
import { toast } from "sonner";

type CustomerActivityRow = {
  id: string;
  time: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string | null;
  kind: "sale" | "payment";
  mode: string | null;
  reference: string;
  saleId: number | null;
  amount: number;
  total: number | null;
  amountPaid: number | null;
};

type SupplierPaymentRow = {
  id: number;
  time: string;
  supplierId: number;
  supplierName: string;
  supplierPhone: string | null;
  note: string | null;
  amount: number;
};

type ExpenseRow = {
  id: number;
  time: string;
  title: string;
  category: string;
  paymentMode: string;
  note: string | null;
  amount: number;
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

export function DailyCollectionClient({
  days,
  fromParam,
  toParam,
  summary,
  customerActivity,
  supplierPayments,
  expenses = [],
}: {
  days: number;
  fromParam?: string;
  toParam?: string;
  summary: {
    cashTotal: number;
    upiTotal: number;
    cardTotal: number;
    creditSalesTotal: number;
    creditCollectedTotal: number;
    /** Walk-in returns refunded over the counter in this period (cash out of the drawer). */
    cashRefundsTotal?: number;
    totalCollected: number;
    supplierPaidTotal: number;
    expensesTotal?: number;
    cashExpensesTotal?: number;
    netCashFlow: number;
  };
  customerActivity: CustomerActivityRow[];
  supplierPayments: SupplierPaymentRow[];
  expenses?: ExpenseRow[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [fromDate, setFromDate] = useState(fromParam ?? "");
  const [toDate, setToDate] = useState(toParam ?? "");
  const [showCustomDates, setShowCustomDates] = useState(Boolean(fromParam && toParam));
  const [customerSearch, setCustomerSearch] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [expenseSearch, setExpenseSearch] = useState("");
  const [editingSale, setEditingSale] = useState<CustomerActivityRow | null>(null);

  const customerQ = customerSearch.trim().toLowerCase();
  const filteredCustomerActivity = customerQ
    ? customerActivity.filter(
        (r) =>
          r.customerName.toLowerCase().includes(customerQ) ||
          r.reference.toLowerCase().includes(customerQ) ||
          (r.mode ? r.mode.toLowerCase().includes(customerQ) : false),
      )
    : customerActivity;

  const supplierQ = supplierSearch.trim().toLowerCase();
  const filteredSupplierPayments = supplierQ
    ? supplierPayments.filter(
        (r) => r.supplierName.toLowerCase().includes(supplierQ) || (r.note ? r.note.toLowerCase().includes(supplierQ) : false),
      )
    : supplierPayments;

  const expenseQ = expenseSearch.trim().toLowerCase();
  const filteredExpenses = expenseQ
    ? expenses.filter(
        (r) =>
          r.title.toLowerCase().includes(expenseQ) ||
          r.category.toLowerCase().includes(expenseQ) ||
          (r.note ? r.note.toLowerCase().includes(expenseQ) : false),
      )
    : expenses;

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

  const periodLabel = fromParam && toParam ? `${fromParam} to ${toParam}` : days === 1 ? "Today" : `Last ${days} days`;

  const summaryMessage = [
    "*RxSync — Daily Collection*",
    periodLabel,
    "",
    `Total Collected: ${formatCurrency(summary.totalCollected)}`,
    `  Cash: ${formatCurrency(summary.cashTotal)}`,
    `  UPI/Card: ${formatCurrency(summary.upiTotal + summary.cardTotal)}`,
    `  Credit Repayments: ${formatCurrency(summary.creditCollectedTotal)}`,
    `  Less refunds (walk-in returns): -${formatCurrency(summary.cashRefundsTotal || 0)}`,
    `Paid to Suppliers: ${formatCurrency(summary.supplierPaidTotal)}`,
    `Store Expenses: ${formatCurrency(summary.expensesTotal || 0)} (Cash: ${formatCurrency(summary.cashExpensesTotal || 0)})`,
    `Net Cash Flow: ${formatCurrency(summary.netCashFlow)}`,
    `Credit/Udhaar Given: ${formatCurrency(summary.creditSalesTotal)}`,
  ].join("\n");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Daily Collection</h2>
          <WhatsAppShareButton message={summaryMessage} label="Share Summary" />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium">Date Range:</span>
          <Select value={fromParam && toParam ? "custom" : days.toString()} onValueChange={handleRangeChange}>
            <SelectTrigger className="w-[10rem] bg-background">
              <SelectValue>
                {(v: string) => ({ "1": "Today", "7": "Last 7 Days", "30": "Last 30 Days", "90": "Last 90 Days", custom: "Custom Date Range" })[v] ?? `Last ${v} Days`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Today</SelectItem>
              <SelectItem value="7">Last 7 Days</SelectItem>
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

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Cash Flow & Inflow Summary ({periodLabel})
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Total Collected" value={formatCurrency(summary.totalCollected)} tone="success" hint={periodLabel} />
          <MetricCard label="Paid to Suppliers" value={formatCurrency(summary.supplierPaidTotal)} tone="warning" hint={periodLabel} />
          <MetricCard
            label="Store Expenses (दुकान खर्च)"
            value={formatCurrency(summary.expensesTotal || 0)}
            tone="warning"
            hint={`Cash: ${formatCurrency(summary.cashExpensesTotal || 0)}`}
          />
          <MetricCard
            label="Net Cash Flow"
            value={formatCurrency(summary.netCashFlow)}
            tone={summary.netCashFlow < 0 ? "warning" : "success"}
            hint="Collected − (Suppliers + Expenses)"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Payment Method Breakdown (Received vs Credit Issued)
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Counter Cash Inflow" value={formatCurrency(summary.cashTotal)} hint="Cash actually received on bills" />
          <MetricCard
            label="Cash Outflow (Expenses + Refunds)"
            value={formatCurrency((summary.cashExpensesTotal || 0) + (summary.cashRefundsTotal || 0))}
            hint={`Expenses ${formatCurrency(summary.cashExpensesTotal || 0)} · Refunds ${formatCurrency(summary.cashRefundsTotal || 0)}`}
            tone={(summary.cashExpensesTotal || 0) + (summary.cashRefundsTotal || 0) > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Net Drawer Cash (गल्ला शिल्लक)"
            value={formatCurrency(summary.cashTotal - (summary.cashExpensesTotal || 0) - (summary.cashRefundsTotal || 0))}
            hint="Expected in physical cash drawer"
            tone="success"
          />
          <MetricCard label="Udhaar Sales Billed" value={formatCurrency(summary.creditSalesTotal)} tone="warning" hint="Uncollected credit sales" />
        </div>
      </div>

      <Tabs defaultValue="customers" className="w-full">
        <TabsList className="flex w-full overflow-x-auto flex-nowrap justify-start h-auto p-1 gap-1 max-sm:grid max-sm:grid-cols-3 sm:w-fit shrink-0">
          <TabsTrigger value="customers" className="flex items-center gap-2 shrink-0 whitespace-nowrap max-sm:min-h-10 max-sm:justify-center max-sm:px-1 max-sm:text-xs">
            <Users className="w-4 h-4 max-sm:hidden" /> <span className="max-sm:hidden">Customer Collections</span>
            <span className="sm:hidden">Customers</span> ({customerActivity.length})
          </TabsTrigger>
          <TabsTrigger value="suppliers" className="flex items-center gap-2 shrink-0 whitespace-nowrap max-sm:min-h-10 max-sm:justify-center max-sm:px-1 max-sm:text-xs">
            <Truck className="w-4 h-4 max-sm:hidden" /> <span className="max-sm:hidden">Supplier Payments</span>
            <span className="sm:hidden">Suppliers</span> ({supplierPayments.length})
          </TabsTrigger>
          <TabsTrigger value="expenses" className="flex items-center gap-2 shrink-0 whitespace-nowrap max-sm:min-h-10 max-sm:justify-center max-sm:px-1 max-sm:text-xs">
            <ReceiptText className="w-4 h-4 max-sm:hidden" /> <span className="max-sm:hidden">Store Expenses</span>
            <span className="sm:hidden">Expenses</span> ({expenses.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="customers" className="mt-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold">Customer Collections</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Every sale and credit repayment for the selected period, newest first.
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                <div className="relative min-w-0 flex-[1_1_14rem] lg:w-56 lg:flex-none">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search by customer, mode, or reference..."
                    className="pl-9 h-8"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2"
                  onClick={() =>
                    downloadRows(
                      `rxsync_daily_collection_customers_${new Date().toISOString().slice(0, 10)}.csv`,
                      ["Date & Time", "Customer", "Type", "Mode", "Reference", "Amount"],
                      filteredCustomerActivity.map((row) => [
                        formatDateTime(row.time),
                        row.customerName,
                        row.kind === "sale" ? "Sale" : "Credit Payment",
                        row.mode ?? "—",
                        row.reference,
                        row.amount.toFixed(2),
                      ]),
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {customerSearch.trim() && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredCustomerActivity.length} of {customerActivity.length} matching &quot;{customerSearch}&quot;
                </p>
              )}
              {filteredCustomerActivity.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="hidden @3xl/table:table-cell">Date &amp; Time</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead className="hidden @3xl/table:table-cell">Type</TableHead>
                      <TableHead className="hidden @3xl/table:table-cell">Mode / Reference</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCustomerActivity.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="hidden whitespace-nowrap text-muted-foreground @3xl/table:table-cell">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium">
                          {row.customerId ? (
                            <Link href={`/dashboard/customers/${row.customerId}`} className="hover:underline">{row.customerName}</Link>
                          ) : (
                            row.customerName
                          )}
                          <span className="block text-[0.6875rem] font-normal capitalize text-muted-foreground @3xl/table:hidden">
                            {formatDateTime(row.time)} · {row.kind === "sale" ? row.mode ?? "sale" : "payment"}
                          </span>
                        </TableCell>
                        <TableCell className="hidden @3xl/table:table-cell">
                          {row.kind === "sale" ? (
                            <Badge variant="outline" className={row.mode === "credit" ? "text-warning border-amber-200 dark:border-amber-400/30" : "text-success border-success/30"}>
                              Sale
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Credit Payment</Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden capitalize text-muted-foreground @3xl/table:table-cell">
                          {row.kind === "sale" && row.saleId ? (
                            <Link href={`/dashboard/sales/${row.saleId}/invoice`} target="_blank" className="hover:underline">
                              {row.mode} · {row.reference}
                            </Link>
                          ) : row.kind === "sale" ? (
                            row.mode
                          ) : (
                            row.reference
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-semibold",
                            row.kind === "sale" && row.mode === "credit" ? "text-warning" : "text-success",
                          )}
                        >
                          {row.customerId ? (
                            <Link href={`/dashboard/customers/${row.customerId}`} className="hover:underline">{formatCurrency(row.amount)}</Link>
                          ) : (
                            formatCurrency(row.amount)
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {row.kind === "sale" && row.saleId ? (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground hover:text-foreground"
                                title="Edit payment mode"
                                onClick={() => setEditingSale(row)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                            <WhatsAppShareButton
                              size="icon-sm"
                              label=""
                              defaultPhone={row.customerPhone}
                              message={[
                                `Hello ${row.customerName},`,
                                row.kind === "sale"
                                  ? `Thank you for your purchase (Invoice ${row.reference}) of ${formatCurrency(row.amount)} on ${formatDateTime(row.time)}.`
                                  : `This confirms we received your payment of ${formatCurrency(row.amount)} on ${formatDateTime(row.time)}. Thank you!`,
                              ].join("\n")}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={1} className="font-bold @3xl/table:hidden">Total</TableCell>
                      <TableCell colSpan={4} className="hidden font-bold @3xl/table:table-cell">Total</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(filteredCustomerActivity.reduce((s, r) => s + r.amount, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {customerSearch.trim() ? "No activity matches your search." : "No customer activity for this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="suppliers" className="mt-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold">Supplier Payments</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">Everything paid out to stockists/suppliers for the selected period.</p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                <div className="relative min-w-0 flex-[1_1_14rem] lg:w-56 lg:flex-none">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={supplierSearch}
                    onChange={(e) => setSupplierSearch(e.target.value)}
                    placeholder="Search by supplier or note..."
                    className="pl-9 h-8"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2"
                  onClick={() =>
                    downloadRows(
                      `rxsync_daily_collection_suppliers_${new Date().toISOString().slice(0, 10)}.csv`,
                      ["Date & Time", "Supplier", "Note", "Amount"],
                      filteredSupplierPayments.map((row) => [formatDateTime(row.time), row.supplierName, row.note ?? "—", row.amount.toFixed(2)]),
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {supplierSearch.trim() && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredSupplierPayments.length} of {supplierPayments.length} matching &quot;{supplierSearch}&quot;
                </p>
              )}
              {filteredSupplierPayments.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date &amp; Time</TableHead>
                      <TableHead>Supplier</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSupplierPayments.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium">
                          <Link href={`/dashboard/suppliers/${row.supplierId}`} className="hover:underline">{row.supplierName}</Link>
                        </TableCell>
                        <TableCell className="max-w-[15rem] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className="text-right font-semibold text-warning">
                          <Link href={`/dashboard/suppliers/${row.supplierId}`} className="hover:underline">{formatCurrency(row.amount)}</Link>
                        </TableCell>
                        <TableCell className="text-right">
                          <WhatsAppShareButton
                            size="icon-sm"
                            label=""
                            defaultPhone={row.supplierPhone}
                            message={`Hello ${row.supplierName},\nThis confirms we paid ${formatCurrency(row.amount)} on ${formatDateTime(row.time)}.${row.note ? ` Note: ${row.note}` : ""}`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={3} className="font-bold">Total Supplier Payments</TableCell>
                      <TableCell className="text-right font-bold text-warning">{formatCurrency(filteredSupplierPayments.reduce((s, r) => s + r.amount, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {supplierSearch.trim() ? "No payments match your search." : "No supplier payments for this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expenses" className="mt-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold">Store Expenses Paid Out (दुकान खर्च)</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Operating expenses paid out of counter cash or bank during this period.
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                <div className="relative min-w-0 flex-[1_1_14rem] lg:w-56 lg:flex-none">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={expenseSearch}
                    onChange={(e) => setExpenseSearch(e.target.value)}
                    placeholder="Search by title, category, or note..."
                    className="pl-9 h-8"
                  />
                </div>
                <Button variant="outline" size="sm" render={<Link href="/dashboard/expenses" />} className="h-8 text-xs">
                  Manage Expenses
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2 text-xs"
                  onClick={() =>
                    downloadRows(
                      `rxsync_daily_expenses_${new Date().toISOString().slice(0, 10)}.csv`,
                      ["Date & Time", "Title / Reason", "Category", "Payment Mode", "Note", "Amount"],
                      filteredExpenses.map((row) => [
                        formatDateTime(row.time),
                        row.title,
                        row.category,
                        row.paymentMode.toUpperCase(),
                        row.note || "",
                        row.amount.toFixed(2),
                      ]),
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {expenseSearch.trim() && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredExpenses.length} of {expenses.length} matching &quot;{expenseSearch}&quot;
                </p>
              )}
              {filteredExpenses.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date &amp; Time</TableHead>
                      <TableHead>Title / Reason</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Paid Via</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExpenses.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium text-foreground">{row.title}</TableCell>
                        <TableCell className="capitalize text-muted-foreground">{row.category.replace(/_/g, " ")}</TableCell>
                        <TableCell>
                          <Badge variant={row.paymentMode === "cash" ? "secondary" : "default"} className="capitalize text-xs font-medium">
                            {row.paymentMode}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[12.5rem] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                        <TableCell className="text-right font-semibold text-rose-600">
                          {formatCurrency(row.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={5} className="font-bold">Total Expenses Paid</TableCell>
                      <TableCell className="text-right font-bold text-rose-600">
                        {formatCurrency(filteredExpenses.reduce((s, r) => s + r.amount, 0))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {expenseSearch.trim() ? "No expenses match your search." : "No store expenses recorded for this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {editingSale && editingSale.saleId ? (
        <EditSalePaymentDialog
          saleId={editingSale.saleId}
          open={!!editingSale}
          onOpenChange={(open) => {
            if (!open) setEditingSale(null);
          }}
        />
      ) : null}
    </div>
  );
}
