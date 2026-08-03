"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { MetricCard } from "../reports/reports-client";
import { useRouter, useSearchParams } from "next/navigation";

export function GrossProfitClient({
  days,
  productBreakdown,
  companyBreakdown,
  areaBreakdown,
  grossProfit,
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
}) {
  const t = useTranslations("Reports");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [profitView, setProfitView] = useState<"daily" | "monthly" | "yearly">("daily");
  const [breakdownView, setBreakdownView] = useState<"product" | "company" | "area">("product");

  const profitRows = profitView === "daily" ? grossProfit.daily : profitView === "monthly" ? grossProfit.monthly : grossProfit.yearly;
  const breakdownRows =
    breakdownView === "product" ? productBreakdown : breakdownView === "company" ? companyBreakdown : areaBreakdown;

  const handleDaysChange = (val: string | null) => {
    if (!val) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("days", val);
    router.push(`?${params.toString()}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{t("tabGrossProfit")}</h2>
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
              <SelectItem value="90">Last 3 Months</SelectItem>
              <SelectItem value="180">Last 6 Months</SelectItem>
              <SelectItem value="365">Last Year</SelectItem>
              <SelectItem value="3650">All Time</SelectItem>
            </SelectContent>
          </Select>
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
