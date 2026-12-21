"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatCurrency, cn } from "@/lib/utils";
import { MetricCard } from "@/components/metric-card";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download, Eye, ArrowUp, ArrowDown } from "lucide-react";

type ProfitDetailItem = {
  saleId: number;
  saleNumber: string;
  saleDate: string;
  medicineName: string;
  company: string;
  quantity: number;
  freeQuantity: number;
  revenue: number;
  cost: number;
  profit: number;
};

type PeriodProfitRow = {
  period: string;
  revenue: number;
  cost: number;
  profit: number;
  items: ProfitDetailItem[];
};

export function GrossProfitClient({
  days,
  productBreakdown,
  companyBreakdown,
  areaBreakdown,
  grossProfit,
  totalExpenses = 0,
  netProfit = 0,
  fromParam,
  toParam,
}: {
  days: number;
  productBreakdown: { name: string; quantity: number; freeQuantity: number; revenue: number }[];
  companyBreakdown: { name: string; quantity: number; freeQuantity: number; revenue: number }[];
  areaBreakdown: { name: string; quantity: number; freeQuantity: number; revenue: number }[];
  grossProfit: {
    total: number;
    daily: PeriodProfitRow[];
    monthly: PeriodProfitRow[];
    yearly: PeriodProfitRow[];
  };
  totalExpenses?: number;
  netProfit?: number;
  fromParam?: string;
  toParam?: string;
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [profitView, setProfitView] = useState<"daily" | "monthly" | "yearly">("daily");
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area">("product");
  const [selectedPeriodRow, setSelectedPeriodRow] = useState<PeriodProfitRow | null>(null);

  const [profitSortField, setProfitSortField] = useState<"period" | "revenue" | "cost" | "profit" | "margin">("period");
  const [profitSortDir, setProfitSortDir] = useState<"asc" | "desc">("desc");
  const [breakdownSortField, setBreakdownSortField] = useState<"name" | "quantity" | "revenue">("revenue");
  const [breakdownSortDir, setBreakdownSortDir] = useState<"asc" | "desc">("desc");

  const [fromDate, setFromDate] = useState(fromParam ?? "");
  const [toDate, setToDate] = useState(toParam ?? "");
  const [showCustomDates, setShowCustomDates] = useState(Boolean(fromParam && toParam));

  const profitRowsRaw = profitView === "daily" ? grossProfit.daily : profitView === "monthly" ? grossProfit.monthly : grossProfit.yearly;
  // Re-sorting on every render (including unrelated ones, like a keystroke in
  // the custom-date inputs below) is wasted work once these arrays cover a
  // full year/all-time range — memoized so it only reruns when the inputs
  // that actually affect the result change.
  const profitRows = useMemo(() => {
    const profitRowsWithMargin = profitRowsRaw.map((row) => ({
      ...row,
      margin: row.revenue > 0 ? (row.profit / row.revenue) * 100 : 0,
    }));
    // Base comparator is always ascending (oldest/smallest first); the
    // direction multiplier flips it for "desc" — so "desc" consistently
    // means "biggest or newest first" across every field, including period.
    const profitSortMultiplier = profitSortDir === "asc" ? 1 : -1;
    return profitRowsWithMargin.sort((a, b) => {
      const base =
        profitSortField === "period"
          ? a.period < b.period ? -1 : a.period > b.period ? 1 : 0
          : a[profitSortField] - b[profitSortField];
      return base * profitSortMultiplier;
    });
  }, [profitRowsRaw, profitSortField, profitSortDir]);

  const breakdownRowsRaw =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : areaBreakdown;
  const breakdownRows = useMemo(() => {
    const breakdownSortMultiplier = breakdownSortDir === "asc" ? 1 : -1;
    return [...breakdownRowsRaw].sort((a, b) => {
      const base =
        breakdownSortField === "name"
          ? a.name < b.name ? -1 : a.name > b.name ? 1 : 0
          : a[breakdownSortField] - b[breakdownSortField];
      return base * breakdownSortMultiplier;
    });
  }, [breakdownRowsRaw, breakdownSortField, breakdownSortDir]);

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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{t("tabGrossProfit")}</h2>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium">Date Range:</span>
          <Select items={{ "7": "Last 7 Days", "15": "Last 15 Days", "30": "Last 30 Days", "90": "Last 90 Days", "365": "Last Year", "3650": "All Time", "custom": "Custom Date Range" }}
            value={fromParam && toParam ? "custom" : days.toString()}
            onValueChange={handleRangeChange}
          >
            <SelectTrigger className="w-[10rem] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 Days</SelectItem>
              <SelectItem value="15">Last 15 Days</SelectItem>
              <SelectItem value="30">Last 30 Days</SelectItem>
              <SelectItem value="90">Last 90 Days</SelectItem>
              <SelectItem value="365">Last Year</SelectItem>
              <SelectItem value="3650">All Time</SelectItem>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          label="Gross Profit (सकल नफा)"
          value={formatCurrency(grossProfit.total)}
          hint="Revenue (excl. GST) − COGS"
          tone={grossProfit.total < 0 ? "destructive" : "success"}
        />
        <MetricCard
          label="Store Expenses (दुकान खर्च)"
          value={formatCurrency(totalExpenses)}
          hint="Rent, Salaries, Light, Tea, Freight"
          tone="warning"
        />
        <MetricCard
          label="Net Profit (खरा निव्वळ नफा)"
          value={formatCurrency(netProfit)}
          hint="Gross Profit − Operating Expenses"
          tone={netProfit < 0 ? "destructive" : "success"}
        />
      </div>

      <div className="flex items-center justify-end">
        <WhatsAppShareButton
          label="Share P&L Summary"
          message={[
            "*RxSync — Profit & Loss Summary*",
            fromParam && toParam ? `${fromParam} to ${toParam}` : `Last ${days} days`,
            "",
            `Gross Profit: ${formatCurrency(grossProfit.total)}`,
            `Store Expenses: ${formatCurrency(totalExpenses)}`,
            `Net Profit: ${formatCurrency(netProfit)}`,
          ].join("\n")}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-semibold">Gross Profit Breakdown</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Click on any row or profit amount to see the exact sales and product breakdown.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Select items={{ "daily": "Daily", "monthly": "Monthly", "yearly": "Yearly" }} value={profitView} onValueChange={(v) => v && setProfitView(v as typeof profitView)}>
              <SelectTrigger className="w-full sm:w-[8.75rem]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="yearly">Yearly</SelectItem>
              </SelectContent>
            </Select>
            <Select value={profitSortField} onValueChange={(v) => v && setProfitSortField(v as typeof profitSortField)}>
              <SelectTrigger className="w-full sm:w-[8.75rem]">
                <SelectValue>{(v: string | null) => (v ? `Sort: ${v[0].toUpperCase()}${v.slice(1)}` : "Sort by")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="period">Period</SelectItem>
                <SelectItem value="revenue">Sales Revenue</SelectItem>
                <SelectItem value="cost">Cost (COGS)</SelectItem>
                <SelectItem value="profit">Gross Profit</SelectItem>
                <SelectItem value="margin">Margin %</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0"
              title={profitSortDir === "asc" ? "Ascending" : "Descending"}
              onClick={() => setProfitSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            >
              {profitSortDir === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {profitRows.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead className="text-right">Sales Revenue</TableHead>
                  <TableHead className="text-right">Cost (COGS)</TableHead>
                  <TableHead className="text-right">Gross Profit</TableHead>
                  <TableHead className="text-right">Margin %</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {profitRows.map((row) => {
                  return (
                    <TableRow
                      key={row.period}
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => setSelectedPeriodRow(row)}
                    >
                      <TableCell className="font-semibold">{row.period}</TableCell>
                      <TableCell className="text-right font-medium">{formatCurrency(row.revenue)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{formatCurrency(row.cost)}</TableCell>
                      <TableCell className={cn("text-right font-bold text-base", row.profit < 0 ? "text-destructive" : "text-success")}>
                        {formatCurrency(row.profit)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant={row.margin >= 0 ? "success" : "destructive"}>
                          {row.margin.toFixed(1)}%
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs gap-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPeriodRow(row);
                          }}
                        >
                          <Eye className="w-3.5 h-3.5" /> View Breakdown
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter>
                <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                  <TableCell className="font-bold">Total</TableCell>
                  <TableCell className="text-right font-bold">{formatCurrency(profitRows.reduce((s, r) => s + r.revenue, 0))}</TableCell>
                  <TableCell className="text-right font-bold text-muted-foreground">{formatCurrency(profitRows.reduce((s, r) => s + r.cost, 0))}</TableCell>
                  <TableCell className={cn("text-right font-bold text-base", profitRows.reduce((s, r) => s + r.profit, 0) < 0 ? "text-destructive" : "text-success")}>
                    {formatCurrency(profitRows.reduce((s, r) => s + r.profit, 0))}
                  </TableCell>
                  <TableCell className="text-right font-bold">
                    {(() => {
                      const totRev = profitRows.reduce((s, r) => s + r.revenue, 0);
                      const totProf = profitRows.reduce((s, r) => s + r.profit, 0);
                      const m = totRev > 0 ? (totProf / totRev) * 100 : 0;
                      return (
                        <Badge variant={m >= 0 ? "success" : "destructive"}>
                          {m.toFixed(1)}%
                        </Badge>
                      );
                    })()}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          ) : (
            <div className="px-6 pb-6 text-sm text-muted-foreground">No sales data for this period.</div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-3">
          <CardTitle className="text-base">Sale Breakdown</CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <Select items={{ "product": "Product-wise", "company": "Company-wise", "area": "Area-wise (Route)" }} value={breakdownView} onValueChange={(v) => v && setBreakdownView(v as typeof breakdownView)}>
              <SelectTrigger className="w-[11.25rem]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="product">Product-wise</SelectItem>
                <SelectItem value="company">Company-wise</SelectItem>
                <SelectItem value="area">Area-wise (Route)</SelectItem>
              </SelectContent>
            </Select>
            <Select value={breakdownSortField} onValueChange={(v) => v && setBreakdownSortField(v as typeof breakdownSortField)}>
              <SelectTrigger className="w-[8.75rem]">
                <SelectValue>{(v: string | null) => (v ? `Sort: ${v[0].toUpperCase()}${v.slice(1)}` : "Sort by")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="quantity">Quantity Sold</SelectItem>
                <SelectItem value="revenue">Sales Revenue</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0"
              title={breakdownSortDir === "asc" ? "Ascending" : "Descending"}
              onClick={() => setBreakdownSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            >
              {breakdownSortDir === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {breakdownRows.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Quantity Sold</TableHead>
                  <TableHead className="text-right">Sales Revenue</TableHead>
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

      <Dialog open={Boolean(selectedPeriodRow)} onOpenChange={(open) => !open && setSelectedPeriodRow(null)}>
        <DialogContent className="flex flex-col max-h-[88vh] w-[95vw] sm:max-w-4xl lg:max-w-5xl p-0 gap-0 overflow-hidden">
          {selectedPeriodRow && (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
                <DialogHeader>
                  <DialogTitle className="text-lg font-bold">
                    Gross Profit Breakdown — {selectedPeriodRow.period}
                  </DialogTitle>
                  <DialogDescription>
                    Detailed sales and product records contributing to the profit of this period.
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-muted/40 rounded-lg border text-center">
                  <span className="text-xs text-muted-foreground block">Revenue</span>
                  <span className="text-base font-bold">{formatCurrency(selectedPeriodRow.revenue)}</span>
                </div>
                <div className="p-3 bg-muted/40 rounded-lg border text-center">
                  <span className="text-xs text-muted-foreground block">Cost of Goods</span>
                  <span className="text-base font-bold text-muted-foreground">{formatCurrency(selectedPeriodRow.cost)}</span>
                </div>
                <div className={cn("p-3 rounded-lg border text-center", selectedPeriodRow.profit < 0 ? "bg-destructive/10 border-destructive/20" : "bg-success/10 border-success/20")}>
                  <span className={cn("text-xs block", selectedPeriodRow.profit < 0 ? "text-destructive" : "text-success")}>Gross Profit</span>
                  <span className={cn("text-base font-bold", selectedPeriodRow.profit < 0 ? "text-destructive" : "text-success")}>
                    {formatCurrency(selectedPeriodRow.profit)}
                  </span>
                </div>
                <div className={cn("p-3 rounded-lg border text-center", selectedPeriodRow.profit < 0 ? "bg-destructive/10 border-destructive/20" : "bg-success/10 border-success/20")}>
                  <span className={cn("text-xs block", selectedPeriodRow.profit < 0 ? "text-destructive" : "text-success")}>Profit Margin</span>
                  <span className={cn("text-base font-bold", selectedPeriodRow.profit < 0 ? "text-destructive" : "text-success")}>
                    {selectedPeriodRow.revenue > 0
                      ? `${((selectedPeriodRow.profit / selectedPeriodRow.revenue) * 100).toFixed(1)}%`
                      : "0.0%"}
                  </span>
                </div>
              </div>

              <div className="flex justify-end">
                <WhatsAppShareButton
                  label="Share this breakdown"
                  message={[
                    `*RxSync — Gross Profit Breakdown*`,
                    selectedPeriodRow.period,
                    "",
                    `Revenue: ${formatCurrency(selectedPeriodRow.revenue)}`,
                    `Cost of Goods: ${formatCurrency(selectedPeriodRow.cost)}`,
                    `Gross Profit: ${formatCurrency(selectedPeriodRow.profit)}`,
                    `Margin: ${selectedPeriodRow.revenue > 0 ? ((selectedPeriodRow.profit / selectedPeriodRow.revenue) * 100).toFixed(1) : "0.0"}%`,
                  ].join("\n")}
                />
              </div>

              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Sales Items ({selectedPeriodRow.items.length})</h4>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-2 text-xs"
                  onClick={() => {
                    const csvLines = [
                      ["Invoice", "Date", "Medicine", "Brand/Company", "Quantity", "Free Quantity", "Revenue", "Cost", "Profit"],
                      ...selectedPeriodRow.items.map((i) => [
                        i.saleNumber,
                        new Date(i.saleDate).toLocaleString(),
                        i.medicineName,
                        i.company,
                        i.quantity,
                        i.freeQuantity,
                        i.revenue.toFixed(2),
                        i.cost.toFixed(2),
                        i.profit.toFixed(2),
                      ]),
                    ].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","));

                    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `profit_breakdown_${selectedPeriodRow.period}.csv`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }}
                >
                  <Download className="w-3.5 h-3.5" /> Export Breakdown CSV
                </Button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Medicine Name</TableHead>
                      <TableHead>Company</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                      <TableHead className="text-right">Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedPeriodRow.items.map((item, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="font-medium text-xs whitespace-nowrap">
                          <Link href={`/dashboard/sales/${item.saleId}/invoice`} target="_blank" className="hover:underline">
                            {item.saleNumber}
                          </Link>
                        </TableCell>
                        <TableCell className="font-medium text-xs whitespace-nowrap">{item.medicineName}</TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{item.company}</TableCell>
                        <TableCell className="text-right text-xs">
                          {item.quantity}
                          {item.freeQuantity > 0 ? (
                            <span className="ml-1 text-warning">+{item.freeQuantity} free</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium whitespace-nowrap">{formatCurrency(item.revenue)}</TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">{formatCurrency(item.cost)}</TableCell>
                        <TableCell className={cn("text-right text-xs font-bold whitespace-nowrap", item.profit < 0 ? "text-destructive" : "text-success")}>
                          {formatCurrency(item.profit)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {selectedPeriodRow.items.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center text-muted-foreground py-6 text-xs">
                          No item records found for this period.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold bg-muted/50 border-t-2 border-border text-xs">
                      <TableCell colSpan={3} className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-bold">
                        {selectedPeriodRow.items.reduce((s, i) => s + i.quantity, 0)}
                        {selectedPeriodRow.items.reduce((s, i) => s + i.freeQuantity, 0) > 0 ? (
                          <span className="ml-1 text-warning">
                            +{selectedPeriodRow.items.reduce((s, i) => s + i.freeQuantity, 0)} free
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-bold">{formatCurrency(selectedPeriodRow.items.reduce((s, i) => s + i.revenue, 0))}</TableCell>
                      <TableCell className="text-right font-bold text-muted-foreground">{formatCurrency(selectedPeriodRow.items.reduce((s, i) => s + i.cost, 0))}</TableCell>
                      <TableCell className={cn("text-right font-bold", selectedPeriodRow.items.reduce((s, i) => s + i.profit, 0) < 0 ? "text-destructive" : "text-success")}>
                        {formatCurrency(selectedPeriodRow.items.reduce((s, i) => s + i.profit, 0))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
      </Dialog>
    </div>
  );
}
