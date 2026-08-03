"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { MetricCard } from "@/components/metric-card";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

export function GrossProfitClient({
  days,
  productBreakdown,
  companyBreakdown,
  areaBreakdown,
  grossProfit,
  fromParam,
  toParam,
}: {
  days: number;
  productBreakdown: { name: string; quantity: number; revenue: number }[];
  companyBreakdown: { name: string; quantity: number; revenue: number }[];
  areaBreakdown: { name: string; quantity: number; revenue: number }[];
  grossProfit: {
    total: number;
    daily: { period: string; profit: number }[];
    monthly: { period: string; profit: number }[];
    yearly: { period: string; profit: number }[];
  };
  fromParam?: string;
  toParam?: string;
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [profitView, setProfitView] = useState<"daily" | "monthly" | "yearly">("daily");
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area">("product");

  const [fromDate, setFromDate] = useState(fromParam ?? "");
  const [toDate, setToDate] = useState(toParam ?? "");
  const [showCustomDates, setShowCustomDates] = useState(Boolean(fromParam && toParam));

  const profitRows = profitView === "daily" ? grossProfit.daily : profitView === "monthly" ? grossProfit.monthly : grossProfit.yearly;
  const breakdownRows =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : areaBreakdown;

  const handleRangeChange = (val: string | null) => {
    if (!val) return;
    if (val === "custom") {
      setShowCustomDates(true);
    } else {
      setShowCustomDates(false);
      const params = new URLSearchParams();
      params.set("days", val);
      router.push(`?${params.toString()}`);
    }
  };

  const applyCustomDates = () => {
    if (!fromDate || !toDate) {
      toast.error("Please pick both start and end dates");
      return;
    }
    const params = new URLSearchParams();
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
              <SelectItem value="365">Last Year</SelectItem>
              <SelectItem value="3650">All Time</SelectItem>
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
        Estimated using each batch&apos;s current purchase price (GST stripped out to match
        revenue) as cost basis — not a true FEFO historical cost, but a close approximation
        at pilot scale.
      </p>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-3">
          <CardTitle className="text-base">Sale Breakdown</CardTitle>
          <Select value={breakdownView} onValueChange={(v) => v && setBreakdownView(v as typeof breakdownView)}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="product">Product-wise</SelectItem>
              <SelectItem value="company">Company-wise</SelectItem>
              <SelectItem value="area">Area-wise</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="px-0">
          {breakdownRows.length > 0 ? (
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
    </div>
  );
}
