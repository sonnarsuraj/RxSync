"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import { MetricCard } from "@/components/metric-card";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { PaymentRequestButton } from "@/components/payment-request-button";
import { ReminderQueue } from "./reminder-queue";

export function OutstandingClient({
  outstandingCustomers,
  outstandingSuppliers,
}: {
  outstandingCustomers: { id: number; name: string; phone: string | null; credit_balance: number }[];
  outstandingSuppliers: { id: number; name: string; phone: string | null; payable_balance: number }[];
}) {
  const [outstandingView, setOutstandingView] = useState<"party" | "stockist">("party");
  const [search, setSearch] = useState("");
  const outstandingRows = outstandingView === "party" ? outstandingCustomers : outstandingSuppliers;
  const totalOutstandingParty = outstandingCustomers.reduce((s, c) => s + c.credit_balance, 0);
  const totalOutstandingStockist = outstandingSuppliers.reduce((s, sup) => s + sup.payable_balance, 0);

  const q = search.trim().toLowerCase();
  const filteredCustomers = q ? outstandingCustomers.filter((c) => c.name.toLowerCase().includes(q)) : outstandingCustomers;
  const filteredSuppliers = q ? outstandingSuppliers.filter((s) => s.name.toLowerCase().includes(q)) : outstandingSuppliers;
  const filteredRows = outstandingView === "party" ? filteredCustomers : filteredSuppliers;
  const filteredTotal =
    outstandingView === "party"
      ? filteredCustomers.reduce((s, c) => s + c.credit_balance, 0)
      : filteredSuppliers.reduce((s, sup) => s + sup.payable_balance, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MetricCard label="Outstanding from customers" value={formatCurrency(totalOutstandingParty)} tone="warning" hint={`${outstandingCustomers.length} customers`} />
        <MetricCard label="Outstanding to stockists" value={formatCurrency(totalOutstandingStockist)} tone="warning" hint={`${outstandingSuppliers.length} suppliers`} />
      </div>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Outstanding Report</CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {outstandingView === "party" ? <ReminderQueue customers={filteredCustomers} /> : null}
            <div className="relative sm:w-56">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name..."
                className="pl-9"
              />
            </div>
            <Select value={outstandingView} onValueChange={(v) => v && setOutstandingView(v as typeof outstandingView)}>
              <SelectTrigger className="w-[10rem]">
                <SelectValue>{(v: string | null) => (v === "stockist" ? "Stockist-wise" : "Party-wise")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="party">Party-wise</SelectItem>
                <SelectItem value="stockist">Stockist-wise</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {search.trim() && (
            <p className="px-6 pb-3 text-xs text-muted-foreground">
              Showing {filteredRows.length} of {outstandingRows.length} matching &quot;{search}&quot;
            </p>
          )}
          {filteredRows.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {outstandingView === "party"
                  ? filteredCustomers.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">
                          <Link href={`/dashboard/customers/${c.id}`} className="hover:underline">{c.name}</Link>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-warning">
                          <Link href={`/dashboard/customers/${c.id}`} className="hover:underline">{formatCurrency(c.credit_balance)}</Link>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                          <PaymentRequestButton customerId={c.id} customerName={c.name} phone={c.phone} variant="ghost" iconOnly className="h-7 w-7 px-0 text-primary" />
                          <WhatsAppShareButton
                            size="icon-sm"
                            label=""
                            defaultPhone={c.phone}
                            message={`Hello ${c.name},\nThis is a friendly reminder that your outstanding credit balance is ${formatCurrency(c.credit_balance)}. Please arrange for payment at your earliest convenience. Thank you!`}
                          />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  : filteredSuppliers.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">
                          <Link href={`/dashboard/suppliers/${s.id}`} className="hover:underline">{s.name}</Link>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-warning">
                          <Link href={`/dashboard/suppliers/${s.id}`} className="hover:underline">{formatCurrency(s.payable_balance)}</Link>
                        </TableCell>
                        <TableCell className="text-right">
                          <WhatsAppShareButton
                            size="icon-sm"
                            label=""
                            defaultPhone={s.phone}
                            message={`Hello ${s.name},\nOur current outstanding payable to you is ${formatCurrency(s.payable_balance)}. We'll settle this soon. Thank you!`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
              </TableBody>
              <TableFooter>
                <TableRow className="font-semibold bg-muted/50 border-t-2 border-border">
                  <TableCell className="font-bold">Total Outstanding</TableCell>
                  <TableCell className="text-right font-bold text-warning">
                    {formatCurrency(filteredTotal)}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          ) : (
            <div className="px-6 pb-6 text-sm text-muted-foreground">
              {search.trim() ? "No match for your search." : "Nothing outstanding."}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
