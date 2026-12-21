"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search } from "lucide-react";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";
import { toast } from "sonner";

type LedgerRow = {
  id: number;
  partyId: number;
  partyName: string;
  type: string;
  amount: number;
  note: string | null;
  createdAt: string;
};

function partyHref(view: "party" | "stockist", partyId: number) {
  return view === "party" ? `/dashboard/customers/${partyId}` : `/dashboard/suppliers/${partyId}`;
}

export function LedgerClient({
  days,
  partyLedger,
  stockistLedger,
  partyPayments,
  stockistPayments,
  fromParam,
  toParam,
}: {
  days: number;
  partyLedger: LedgerRow[];
  stockistLedger: LedgerRow[];
  partyPayments: LedgerRow[];
  stockistPayments: LedgerRow[];
  fromParam?: string;
  toParam?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [ledgerView, setLedgerView] = useState<"party" | "stockist">("party");
  const [paymentsView, setPaymentsView] = useState<"party" | "stockist">("party");

  const [fromDate, setFromDate] = useState(fromParam ?? "");
  const [toDate, setToDate] = useState(toParam ?? "");
  const [showCustomDates, setShowCustomDates] = useState(Boolean(fromParam && toParam));
  const [search, setSearch] = useState("");

  const ledgerRows = ledgerView === "party" ? partyLedger : stockistLedger;
  const paymentRows = paymentsView === "party" ? partyPayments : stockistPayments;

  const matchesSearch = (row: LedgerRow, query: string) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      row.partyName.toLowerCase().includes(q) ||
      row.type.replace("_", " ").toLowerCase().includes(q) ||
      (row.note ? row.note.toLowerCase().includes(q) : false)
    );
  };

  const filteredLedgerRows = ledgerRows.filter((r) => matchesSearch(r, search));
  const filteredPaymentRows = paymentRows.filter((r) => matchesSearch(r, search));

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
        <h2 className="text-xl font-semibold tracking-tight">Ledger & Payments</h2>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium">Date Range:</span>
          <Select items={{ "7": "Last 7 Days", "15": "Last 15 Days", "30": "Last 30 Days", "90": "Last 3 Months", "180": "Last 6 Months", "365": "Last Year", "3650": "All Time", "custom": "Custom Date Range" }}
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
              <SelectItem value="90">Last 3 Months</SelectItem>
              <SelectItem value="180">Last 6 Months</SelectItem>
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

      <div className="relative sm:max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, type, or note..."
          className="pl-9"
        />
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
              <Select items={{ "party": "Party-wise", "stockist": "Stockist-wise" }} value={ledgerView} onValueChange={(v) => v && setLedgerView(v as typeof ledgerView)}>
                <SelectTrigger className="w-[10rem]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">Party-wise</SelectItem>
                  <SelectItem value="stockist">Stockist-wise</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {search.trim() && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredLedgerRows.length} of {ledgerRows.length} entries matching &quot;{search}&quot;
                </p>
              )}
              {filteredLedgerRows.length > 0 ? (
                <div className="overflow-x-auto">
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
                      {filteredLedgerRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                          <TableCell className="font-medium">
                            <Link href={partyHref(ledgerView, row.partyId)} className="hover:underline">{row.partyName}</Link>
                          </TableCell>
                          <TableCell className="capitalize">{row.type.replace("_", " ")}</TableCell>
                          <TableCell className="max-w-[15rem] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                          <TableCell className={cn("text-right font-semibold", row.amount > 0 ? "text-warning" : "text-success")}>
                            <Link href={partyHref(ledgerView, row.partyId)} className="hover:underline">
                              {row.amount > 0 ? "+" : "−"}{formatCurrency(Math.abs(row.amount))}
                            </Link>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                        <TableCell colSpan={4} className="font-bold">Net Total</TableCell>
                        <TableCell className={cn("text-right font-bold", filteredLedgerRows.reduce((s, r) => s + r.amount, 0) > 0 ? "text-warning" : "text-success")}>
                          {(() => {
                            const tot = filteredLedgerRows.reduce((s, r) => s + r.amount, 0);
                            return `${tot > 0 ? "+" : "−"}${formatCurrency(Math.abs(tot))}`;
                          })()}
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {search.trim() ? "No ledger entries match your search." : "No ledger activity for this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Payments</CardTitle>
              <Select items={{ "party": "Party payments received", "stockist": "Stockist payments made" }} value={paymentsView} onValueChange={(v) => v && setPaymentsView(v as typeof paymentsView)}>
                <SelectTrigger className="w-[12.5rem]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">Party payments received</SelectItem>
                  <SelectItem value="stockist">Stockist payments made</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="px-0">
              {search.trim() && (
                <p className="px-6 pb-3 text-xs text-muted-foreground">
                  Showing {filteredPaymentRows.length} of {paymentRows.length} entries matching &quot;{search}&quot;
                </p>
              )}
              {filteredPaymentRows.length > 0 ? (
                <div className="overflow-x-auto">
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
                      {filteredPaymentRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                          <TableCell className="font-medium">
                            <Link href={partyHref(paymentsView, row.partyId)} className="hover:underline">{row.partyName}</Link>
                          </TableCell>
                          <TableCell className="max-w-[15rem] truncate text-muted-foreground">{row.note || "—"}</TableCell>
                          <TableCell className="text-right font-semibold">
                            <Link href={partyHref(paymentsView, row.partyId)} className="hover:underline">{formatCurrency(Math.abs(row.amount))}</Link>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                        <TableCell colSpan={3} className="font-bold">Total Payments</TableCell>
                        <TableCell className="text-right font-bold">
                          {formatCurrency(filteredPaymentRows.reduce((s, r) => s + Math.abs(r.amount), 0))}
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              ) : (
                <div className="px-6 pb-6 text-sm text-muted-foreground">
                  {search.trim() ? "No payments match your search." : "No payments recorded for this period."}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
