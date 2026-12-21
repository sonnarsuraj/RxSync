"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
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
import { AGE_BUCKETS, defaulterScore, summariseBuckets, type AgeBucket } from "@/lib/ageing";
import { cn } from "@/lib/utils";

type DebtorRow = {
  id: number;
  name: string;
  phone: string | null;
  credit_balance: number;
  ageDays: number | null;
  ageBucket: AgeBucket | null;
  oldestDate: string | null;
  ageIsOpening: boolean;
};
type SortKey = "balance" | "oldest" | "defaulters";

const CHIP_TONE: Record<AgeBucket, string> = {
  b0_30: "bg-muted text-muted-foreground",
  b31_60: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
  b61_90: "bg-orange-100 text-orange-900 dark:bg-orange-500/15 dark:text-orange-200",
  b90_plus: "bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-200",
};

export function OutstandingClient({
  outstandingCustomers,
  outstandingSuppliers,
}: {
  outstandingCustomers: DebtorRow[];
  outstandingSuppliers: { id: number; name: string; phone: string | null; payable_balance: number }[];
}) {
  const [outstandingView, setOutstandingView] = useState<"party" | "stockist">("party");
  const [search, setSearch] = useState("");
  const t = useTranslations("Ageing");
  const [sort, setSort] = useState<SortKey>("balance");
  const [bucketFilter, setBucketFilter] = useState<AgeBucket | "undated" | null>(null);
  const summary = useMemo(() => {
    const s = summariseBuckets(
      outstandingCustomers.map((c) => ({
        balance: c.credit_balance,
        ageing: c.ageBucket ? { bucket: c.ageBucket, openAmount: c.credit_balance, advance: 0, lots: [], oldestDate: c.oldestDate, days: c.ageDays, oldestIsOpening: c.ageIsOpening } : null,
      })),
    );
    return s;
  }, [outstandingCustomers]);
  const outstandingRows = outstandingView === "party" ? outstandingCustomers : outstandingSuppliers;
  const totalOutstandingParty = outstandingCustomers.reduce((s, c) => s + c.credit_balance, 0);
  const totalOutstandingStockist = outstandingSuppliers.reduce((s, sup) => s + sup.payable_balance, 0);

  const q = search.trim().toLowerCase();
  const searchedCustomers = q ? outstandingCustomers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q))) : outstandingCustomers;
  // Cheap enough to compute every render; a memo here depended on a value that is itself recomputed each render.
  const filteredCustomers = (() => {
    const byBucket = bucketFilter
      ? searchedCustomers.filter((c) => (bucketFilter === "undated" ? c.ageBucket === null : c.ageBucket === bucketFilter))
      : searchedCustomers;
    if (sort === "balance") return byBucket;
    return [...byBucket].sort((a, b) =>
      sort === "oldest"
        ? (b.ageDays ?? -1) - (a.ageDays ?? -1) || b.credit_balance - a.credit_balance
        : defaulterScore(b.credit_balance, b.ageDays) - defaulterScore(a.credit_balance, a.ageDays) || b.credit_balance - a.credit_balance,
    );
  })();
  const filteredSuppliers = q ? outstandingSuppliers.filter((s) => s.name.toLowerCase().includes(q) || (s.phone && s.phone.includes(q))) : outstandingSuppliers;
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
      {outstandingView === "party" && outstandingCustomers.length > 0 ? (
        <section aria-label={t("title")} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            {bucketFilter ? (
              <button type="button" onClick={() => setBucketFilter(null)} className="min-h-10 whitespace-nowrap px-2 text-xs font-medium text-primary hover:underline">
                {t("showAll")}
              </button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
            {AGE_BUCKETS.map((b) => {
              const cell = summary[b.key];
              const active = bucketFilter === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBucketFilter(active ? null : b.key)}
                  className={cn(
                    "min-w-0 rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40",
                    active ? "border-primary ring-1 ring-primary/30" : "border-border",
                  )}
                >
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[0.6875rem] font-medium", CHIP_TONE[b.key])}>{t(b.key)}</span>
                  <p className="mt-1 truncate font-heading text-base font-bold tabular-nums">{formatCurrency(cell.amount)}</p>
                  <p className="text-[0.71875rem] text-muted-foreground">{t("customers", { count: cell.customers })}</p>
                </button>
              );
            })}
            {summary.undated.customers > 0 ? (
              <button
                type="button"
                aria-pressed={bucketFilter === "undated"}
                onClick={() => setBucketFilter(bucketFilter === "undated" ? null : "undated")}
                className={cn(
                  "min-w-0 rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40",
                  bucketFilter === "undated" ? "border-primary ring-1 ring-primary/30" : "border-border",
                )}
              >
                <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">{t("undated")}</span>
                <p className="mt-1 truncate font-heading text-base font-bold tabular-nums">{formatCurrency(summary.undated.amount)}</p>
                <p className="text-[0.71875rem] text-muted-foreground">{t("customers", { count: summary.undated.customers })}</p>
              </button>
            ) : null}
          </div>
          <p className="text-[0.71875rem] text-muted-foreground">{t("help")}</p>
        </section>
      ) : null}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Outstanding Report</CardTitle>
          <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto">
            {outstandingView === "party" ? <ReminderQueue customers={filteredCustomers} /> : null}
            <div className="relative min-w-0 flex-[1_1_14rem] xl:w-56 xl:flex-none">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name..."
                className="pl-9"
              />
            </div>
            {outstandingView === "party" ? (
              <Select value={sort} onValueChange={(v) => v && setSort(v as SortKey)}>
                <SelectTrigger className="min-w-36 flex-1 xl:w-[11rem] xl:flex-none" aria-label={t("sortBy")}>
                  <SelectValue>{(v: string | null) => (v === "oldest" ? t("sortOldest") : v === "defaulters" ? t("sortDefaulters") : t("sortBalance"))}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="balance">{t("sortBalance")}</SelectItem>
                  <SelectItem value="oldest">{t("sortOldest")}</SelectItem>
                  <SelectItem value="defaulters">{t("sortDefaulters")}</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <Select value={outstandingView} onValueChange={(v) => v && setOutstandingView(v as typeof outstandingView)}>
              <SelectTrigger className="min-w-32 flex-1 xl:w-[10rem] xl:flex-none">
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
                  {outstandingView === "party" ? <TableHead>{t("age")}</TableHead> : null}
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
                        <TableCell>
                          {c.ageBucket && c.ageDays !== null ? (
                            <span
                              title={c.ageIsOpening ? t("openingNote") : undefined}
                              className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums", CHIP_TONE[c.ageBucket])}
                            >
                              {t("days", { count: c.ageDays })}
                              {c.ageIsOpening ? "*" : ""}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">{t("undated")}</span>
                          )}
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
                  {outstandingView === "party" ? <TableCell /> : null}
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
