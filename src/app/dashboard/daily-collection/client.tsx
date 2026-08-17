"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Users, Truck, ReceiptText } from "lucide-react";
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
            <SelectTrigger className="w-[160px] bg-background">
              <SelectValue />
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Counter Cash Inflow" value={formatCurrency(summary.cashTotal)} hint="From cash sales" />
        <MetricCard
          label="Cash Outflow (Expenses)"
          value={formatCurrency(summary.cashExpensesTotal || 0)}
          hint="Paid from drawer"
          tone={summary.cashExpensesTotal && summary.cashExpensesTotal > 0 ? "warning" : "default"}
        />
        <MetricCard
          label="Net Drawer Cash (गल्ला शिल्लक)"
          value={formatCurrency(summary.cashTotal - (summary.cashExpensesTotal || 0))}
          hint="Expected in physical cash drawer"
          tone="success"
        />
        <MetricCard label="UPI & Card Online" value={formatCurrency(summary.upiTotal + summary.cardTotal)} hint="Bank credited" />
      </div>

      <Tabs defaultValue="customers" className="w-full">
        <TabsList className="flex w-full overflow-x-auto flex-nowrap justify-start h-auto p-1 gap-1 sm:w-fit shrink-0">
          <TabsTrigger value="customers" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <Users className="w-4 h-4" /> Customer Collections ({customerActivity.length})
          </TabsTrigger>
          <TabsTrigger value="suppliers" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <Truck className="w-4 h-4" /> Supplier Payments ({supplierPayments.length})
          </TabsTrigger>
          <TabsTrigger value="expenses" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <ReceiptText className="w-4 h-4" /> Store Expenses ({expenses.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="customers" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold">Customer Collections</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Every sale and credit repayment for the selected period, newest first.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-2"
                onClick={() =>
                  downloadRows(
                    `rxsync_daily_collection_customers_${new Date().toISOString().slice(0, 10)}.csv`,
                    ["Date & Time", "Customer", "Type", "Mode", "Reference", "Amount"],
                    customerActivity.map((row) => [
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
            </CardHeader>
            <CardContent className="px-0">
              {customerActivity.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date &amp; Time</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Mode / Reference</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customerActivity.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium">
                          {row.customerId ? (
                            <Link href={`/dashboard/customers/${row.customerId}`} className="hover:underline">{row.customerName}</Link>
                          ) : (
                            row.customerName
                          )}
                        </TableCell>
                        <TableCell>
                          {row.kind === "sale" ? (
                            <Badge variant="outline" className={row.mode === "credit" ? "text-warning border-warning/30" : "text-success border-success/30"}>
                              Sale
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Credit Payment</Badge>
                          )}
                        </TableCell>
                        <TableCell className="capitalize text-muted-foreground">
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
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                      <TableCell colSpan={4} className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(customerActivity.reduce((s, r) => s + r.amount, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No customer activity for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="suppliers" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold">Supplier Payments</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">Everything paid out to stockists/suppliers for the selected period.</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-2"
                onClick={() =>
                  downloadRows(
                    `rxsync_daily_collection_suppliers_${new Date().toISOString().slice(0, 10)}.csv`,
                    ["Date & Time", "Supplier", "Note", "Amount"],
                    supplierPayments.map((row) => [formatDateTime(row.time), row.supplierName, row.note ?? "—", row.amount.toFixed(2)]),
                  )
                }
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              {supplierPayments.length > 0 ? (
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
                    {supplierPayments.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium">
                          <Link href={`/dashboard/suppliers/${row.supplierId}`} className="hover:underline">{row.supplierName}</Link>
                        </TableCell>
                        <TableCell className="max-w-[240px] truncate text-muted-foreground">{row.note || "—"}</TableCell>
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
                      <TableCell className="text-right font-bold text-warning">{formatCurrency(supplierPayments.reduce((s, r) => s + r.amount, 0))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No supplier payments for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expenses" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold">Store Expenses Paid Out (दुकान खर्च)</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Operating expenses paid out of counter cash or bank during this period.
                </p>
              </div>
              <div className="flex items-center gap-2">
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
                      expenses.map((row) => [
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
              {expenses.length > 0 ? (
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
                    {expenses.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.time)}</TableCell>
                        <TableCell className="font-medium text-foreground">{row.title}</TableCell>
                        <TableCell className="capitalize text-muted-foreground">{row.category.replace(/_/g, " ")}</TableCell>
                        <TableCell>
                          <Badge variant={row.paymentMode === "cash" ? "secondary" : "default"} className="capitalize text-xs font-medium">
                            {row.paymentMode}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-muted-foreground">{row.note || "—"}</TableCell>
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
                        {formatCurrency(expenses.reduce((s, r) => s + r.amount, 0))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">No store expenses recorded for this period.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
