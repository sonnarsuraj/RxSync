"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";

type LedgerRow = {
  id: number;
  partyName: string;
  type: string;
  amount: number;
  note: string | null;
  createdAt: string;
};

export function LedgerClient({
  days,
  partyLedger,
  stockistLedger,
  partyPayments,
  stockistPayments,
}: {
  days: number;
  partyLedger: LedgerRow[];
  stockistLedger: LedgerRow[];
  partyPayments: LedgerRow[];
  stockistPayments: LedgerRow[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [ledgerView, setLedgerView] = useState<"party" | "stockist">("party");
  const [paymentsView, setPaymentsView] = useState<"party" | "stockist">("party");

  const ledgerRows = ledgerView === "party" ? partyLedger : stockistLedger;
  const paymentRows = paymentsView === "party" ? partyPayments : stockistPayments;

  const handleDaysChange = (val: string | null) => {
    if (!val) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("days", val);
    router.push(`?${params.toString()}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Ledger & Payments</h2>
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

      <Tabs defaultValue="ledger" className="w-full">
        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-border pb-4">
          <TabsList className="bg-muted">
            <TabsTrigger value="ledger">All Transactions</TabsTrigger>
            <TabsTrigger value="payments">Payments Only</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="ledger" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Ledger Activity</CardTitle>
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
      </Tabs>
    </div>
  );
}
