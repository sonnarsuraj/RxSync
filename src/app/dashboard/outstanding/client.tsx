"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import { MetricCard } from "../reports/reports-client";

export function OutstandingClient({
  outstandingCustomers,
  outstandingSuppliers,
}: {
  outstandingCustomers: { id: number; name: string; credit_balance: number }[];
  outstandingSuppliers: { id: number; name: string; payable_balance: number }[];
}) {
  const [outstandingView, setOutstandingView] = useState<"party" | "stockist">("party");
  const outstandingRows = outstandingView === "party" ? outstandingCustomers : outstandingSuppliers;
  const totalOutstandingParty = outstandingCustomers.reduce((s, c) => s + c.credit_balance, 0);
  const totalOutstandingStockist = outstandingSuppliers.reduce((s, sup) => s + sup.payable_balance, 0);

  return (
    <div className="flex flex-col gap-6">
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
    </div>
  );
}
