"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MetricCard } from "@/components/metric-card";
import { addMonths, lastMonths, monthLabel } from "@/lib/month-utils";
import type { Pnl } from "@/lib/profit-loss";
import { cn, formatCurrency } from "@/lib/utils";
import { CsvButton } from "../_shared/csv-button";
import { DeltaChip } from "../_money/delta-chip";
import { useCategoryLabel } from "../_money/use-category-label";

type Row = { key: string; label: string; cur: number; prev: number; kind?: "total" | "sub" | "head" | "net"; goodWhenUp?: boolean; note?: string };

// Printing: hide the app shell (sidebar, top bar, bottom tabs) and the on-screen controls so the page reads as a
// plain statement. Scoped with :has() to this page only.
const PRINT_CSS = `@media print {
  body:has([data-print-root]) :is(aside, header, nav) { display: none !important; }
  body:has([data-print-root]) main { padding: 0 !important; margin: 0 !important; }
  body:has([data-print-root]) { background: #fff !important; }
}`;

export function ProfitLossClient({
  month,
  prevMonth,
  thisMonth,
  cur,
  prev,
}: {
  month: string;
  prevMonth: string;
  thisMonth: string;
  cur: Pnl;
  prev: Pnl;
}) {
  const t = useTranslations("MoneyInsights");
  const catLabel = useCategoryLabel();
  const router = useRouter();
  const months = useMemo(() => lastMonths(24, thisMonth).reverse(), [thisMonth]);
  const nextMonth = addMonths(month, 1);
  const hasNext = nextMonth <= thisMonth;

  const rows = useMemo<Row[]>(() => {
    const cats = [...new Set([...cur.expensesByCategory, ...prev.expensesByCategory].map((e) => e.category))];
    const amount = (p: Pnl, c: string) => p.expensesByCategory.find((e) => e.category === c)?.amount ?? 0;
    cats.sort((a, b) => amount(cur, b) + amount(prev, b) - (amount(cur, a) + amount(prev, a)));
    return [
      { key: "sales", label: t("plSales"), cur: cur.grossSales, prev: prev.grossSales },
      { key: "returns", label: t("plReturns"), cur: -cur.returns, prev: -prev.returns, goodWhenUp: false },
      { key: "net", label: t("plNetRevenue"), cur: cur.netRevenue, prev: prev.netRevenue, kind: "total" },
      { key: "cogs", label: t("plCogs"), cur: -cur.cogs, prev: -prev.cogs, goodWhenUp: false },
      {
        key: "gross",
        label: t("plGrossProfit"),
        cur: cur.grossProfit,
        prev: prev.grossProfit,
        kind: "total",
        note: cur.marginPct === null ? undefined : t("plMarginNote", { pct: cur.marginPct }),
      },
      { key: "exp-head", label: t("plExpenses"), cur: 0, prev: 0, kind: "head" },
      ...cats.map((c) => ({ key: `exp-${c}`, label: catLabel(c), cur: -amount(cur, c), prev: -amount(prev, c), kind: "sub" as const, goodWhenUp: false })),
      { key: "exp-total", label: t("plTotalExpenses"), cur: -cur.totalExpenses, prev: -prev.totalExpenses, kind: "total", goodWhenUp: false },
      { key: "np", label: t("plNetProfit"), cur: cur.netProfit, prev: prev.netProfit, kind: "net" },
    ];
  }, [cur, prev, t, catLabel]);

  const csvRows = rows
    .filter((r) => r.kind !== "head")
    .map((r) => [r.label, r.cur.toFixed(2), r.prev.toFixed(2)] as (string | number)[]);

  return (
    <div className="flex flex-col gap-5" data-print-root>
      <style>{PRINT_CSS}</style>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div className="flex items-center gap-2">
          <Link
            href={`?month=${prevMonth}`}
            scroll={false}
            aria-label={t("prevMonth")}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted sm:size-9"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <Select value={month} onValueChange={(v) => v && router.push(`?month=${v}`, { scroll: false })}>
            <SelectTrigger className="w-full min-w-[9rem] sm:w-[11rem]" aria-label={t("pickMonth")}>
              <SelectValue>{(v: string | null) => (v ? monthLabel(v) : "")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasNext ? (
            <Link
              href={`?month=${nextMonth}`}
              scroll={false}
              aria-label={t("nextMonth")}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted sm:size-9"
            >
              <ChevronRight className="size-4" />
            </Link>
          ) : (
            <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card opacity-40 sm:size-9">
              <ChevronRight className="size-4" />
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <CsvButton
            filename={`profit-loss-${month}.csv`}
            header={[t("plLine"), monthLabel(month), monthLabel(prevMonth)]}
            rows={csvRows}
            label={t("csv")}
          />
          <Button type="button" variant="outline" className="whitespace-nowrap" onClick={() => window.print()}>
            <Printer className="size-4" /> {t("print")}
          </Button>
        </div>
      </div>

      <h2 className="text-base font-semibold">
        {t("plHeading", { month: monthLabel(month) })}
      </h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricCard label={t("plNetRevenue")} value={formatCurrency(cur.netRevenue)} hint={t("billsCount", { count: cur.billCount })} />
        <MetricCard
          label={t("plGrossProfit")}
          value={formatCurrency(cur.grossProfit)}
          tone={cur.grossProfit < 0 ? "destructive" : "success"}
          hint={cur.marginPct === null ? t("noRevenue") : t("plMarginNote", { pct: cur.marginPct })}
        />
        <MetricCard label={t("plNetProfit")} value={formatCurrency(cur.netProfit)} tone={cur.netProfit < 0 ? "destructive" : "success"} hint={t("afterExpenses", { amount: formatCurrency(cur.totalExpenses) })} />
      </div>

      {cur.unknownCostLines > 0 ? (
        <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t("unknownCost", { count: cur.unknownCostLines })}</span>
        </div>
      ) : null}

      <Card>
        <CardContent className="px-0 py-0">
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 border-b border-border px-3 py-2 text-[0.71875rem] font-medium text-muted-foreground sm:grid-cols-[1fr_8rem_8rem_5.5rem] sm:px-4">
            <span>{t("plLine")}</span>
            <span className="text-right">{monthLabel(month)}</span>
            <span className="hidden text-right sm:block">{monthLabel(prevMonth)}</span>
            <span className="hidden text-right sm:block">{t("change")}</span>
          </div>
          <ul>
            {rows.map((r) => {
              if (r.kind === "head") {
                return (
                  <li key={r.key} className="border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:px-4">
                    {r.label}
                  </li>
                );
              }
              const strong = r.kind === "total" || r.kind === "net";
              return (
                <li
                  key={r.key}
                  className={cn(
                    "grid grid-cols-[1fr_auto] items-center gap-x-3 border-b border-border px-3 py-2.5 last:border-b-0 sm:grid-cols-[1fr_8rem_8rem_5.5rem] sm:px-4",
                    strong && "bg-muted/30 font-semibold",
                    r.kind === "net" && "bg-primary/5 text-base",
                    r.kind === "sub" && "text-sm",
                  )}
                >
                  <span className={cn("min-w-0", r.kind === "sub" && "pl-3 sm:pl-5")}>
                    <span className="block truncate">{r.label}</span>
                    {r.note ? <span className="block text-[0.71875rem] font-normal text-muted-foreground">{r.note}</span> : null}
                  </span>
                  <span className="flex flex-col items-end gap-0.5 sm:block sm:text-right">
                    <span className={cn("tabular-nums", r.cur < 0 && r.kind === "net" && "text-destructive")}>{formatCurrency(r.cur === 0 ? 0 : r.cur)}</span>
                    <span className="sm:hidden print:hidden">
                      <DeltaChip cur={r.goodWhenUp === false ? Math.abs(r.cur) : r.cur} prev={r.goodWhenUp === false ? Math.abs(r.prev) : r.prev} goodWhenUp={r.goodWhenUp ?? true} />
                    </span>
                  </span>
                  <span className="hidden text-right tabular-nums text-muted-foreground sm:block">{formatCurrency(r.prev === 0 ? 0 : r.prev)}</span>
                  <span className="hidden justify-end sm:flex">
                    <DeltaChip cur={r.goodWhenUp === false ? Math.abs(r.cur) : r.cur} prev={r.goodWhenUp === false ? Math.abs(r.prev) : r.prev} goodWhenUp={r.goodWhenUp ?? true} />
                  </span>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">{t("plBasis")}</p>
    </div>
  );
}
