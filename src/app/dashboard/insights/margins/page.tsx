import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, Percent } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { getStartOfTodayIST } from "@/lib/date-utils";
import { computeLineGst } from "@/lib/gst-calculations";
import { billFactor } from "@/lib/profit-loss";
import { groupMargins, totalMargin, LOW_MARGIN_PCT, type MarginLine } from "@/lib/margins";
import { cn, formatCurrency } from "@/lib/utils";
import { CsvButton } from "../_shared/csv-button";
import { PillLinks } from "../_shared/pills";
import { EmptyState } from "../_shared/empty-state";
import { chunk, loadBatchCosts, loadSaleLines } from "../_money/data";

const DAY_OPTIONS = [30, 90] as const;
const BY_OPTIONS = ["category", "company", "supplier"] as const;
type By = (typeof BY_OPTIONS)[number];

type PurchaseLink = { batch_id: number; purchases: { purchase_date: string; suppliers: { name: string } | null } | null };

export default async function MarginsPage({ searchParams }: { searchParams: Promise<{ days?: string; by?: string }> }) {
  const t = await getTranslations("Insights");
  const m = await getTranslations("MoneyInsights");
  const sp = await searchParams;
  const days = (DAY_OPTIONS as readonly number[]).includes(Number(sp.days)) ? Number(sp.days) : 30;
  const by: By = (BY_OPTIONS as readonly string[]).includes(sp.by ?? "") ? (sp.by as By) : "category";

  const profile = await getCurrentProfile();
  if (!profile || !canViewPurchaseCost(profile.role)) redirect("/dashboard");
  const storeId = profile.store_id;
  const intro = <PageIntro title={t("marginsTitle")} description={t("marginsDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
        {intro}
        <EmptyState icon={<Percent className="size-5" />} title={m("noStore")} />
      </div>
    );
  }
  const supabase = await createClient();

  const start = new Date(getStartOfTodayIST().getTime() - (days - 1) * 86_400_000);
  const end = new Date(getStartOfTodayIST().getTime() + 86_400_000);
  const lines = await loadSaleLines(supabase, storeId, start.toISOString(), end.toISOString());
  const batchIds = lines.data.map((l) => l.batch_id).filter((id): id is number => id !== null);
  const costs = await loadBatchCosts(supabase, batchIds);

  // Supplier = whoever the batch was most recently bought from (batch -> purchase line -> purchase -> supplier).
  const supplierByBatch = new Map<number, string>();
  if (by === "supplier") {
    const links = await Promise.all(
      chunk([...new Set(batchIds)], 150).map((ids) =>
        supabase
          .from("purchase_items")
          .select("batch_id, purchases(purchase_date, suppliers(name))")
          .in("batch_id", ids)
          .returns<PurchaseLink[]>(),
      ),
    );
    const latest = new Map<number, string>();
    for (const { data } of links) {
      for (const row of data ?? []) {
        const name = row.purchases?.suppliers?.name;
        const date = row.purchases?.purchase_date ?? "";
        if (!name || (latest.has(row.batch_id) && (latest.get(row.batch_id) as string) > date)) continue;
        latest.set(row.batch_id, date);
        supplierByBatch.set(row.batch_id, name);
      }
    }
  }

  const unspecified = m("unspecified");
  const marginLines: MarginLine[] = lines.data.map((l) => {
    const { lineTaxable } = computeLineGst(l, l.sales.sale_date);
    const unit = l.batch_id !== null ? costs.get(l.batch_id) : undefined;
    const group =
      by === "category"
        ? (l.medicines?.category?.trim() || m("uncategorised"))
        : by === "company"
          ? (l.medicines?.company?.trim() || unspecified)
          : ((l.batch_id !== null ? supplierByBatch.get(l.batch_id) : undefined) ?? m("unknownSupplier"));
    return { group, taxable: lineTaxable * billFactor(l.sales), cost: (l.quantity + l.free_quantity) * (unit ?? 0), costKnown: unit !== undefined };
  });
  const rows = groupMargins(marginLines);
  const total = totalMargin(rows);
  const lowRows = rows.filter((r) => r.low);

  const href = (d: number, b: By) => `?days=${d}&by=${b}`;

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      {intro}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <PillLinks
            ariaLabel={m("groupBy")}
            active={by}
            options={BY_OPTIONS.map((b) => ({ value: b, label: m(`by_${b}`), href: href(days, b) }))}
          />
          <PillLinks
            ariaLabel={m("period")}
            active={String(days)}
            options={DAY_OPTIONS.map((d) => ({ value: String(d), label: m("lastDays", { count: d }), href: href(d, by) }))}
          />
        </div>
        <CsvButton
          filename={`margins-${by}-${days}d.csv`}
          header={[m(`by_${by}`), m("revenue"), m("cost"), m("profit"), m("margin"), m("unknownShareCol")]}
          rows={rows.map((r) => [r.group, r.revenue.toFixed(2), r.cost.toFixed(2), r.profit.toFixed(2), r.marginPct ?? "", Math.round(r.unknownShare * 100)])}
          label={m("csv")}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Percent className="size-5" />} title={m("noSales")} hint={m("noSalesHint")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label={m("revenue")} value={formatCurrency(total.revenue)} hint={m("exGst")} />
            <MetricCard label={m("cost")} value={formatCurrency(total.cost)} />
            <MetricCard label={m("margin")} value={total.marginPct === null ? "-" : `${total.marginPct}%`} tone={total.marginPct !== null && total.marginPct < LOW_MARGIN_PCT ? "warning" : "success"} hint={formatCurrency(total.profit)} />
            <MetricCard label={m("lowMarginGroups")} value={String(lowRows.length)} tone={lowRows.length > 0 ? "warning" : "default"} hint={m("belowPct", { pct: LOW_MARGIN_PCT })} />
          </div>

          {lowRows.length > 0 ? (
            <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{m("lowMarginNote", { pct: LOW_MARGIN_PCT, names: lowRows.slice(0, 5).map((r) => r.group).join(", ") })}</span>
            </div>
          ) : null}

          <Card>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{m(`by_${by}`)}</TableHead>
                    <TableHead className="text-right">{m("revenue")}</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">{m("cost")}</TableHead>
                    <TableHead className="hidden text-right md:table-cell">{m("profit")}</TableHead>
                    <TableHead className="text-right">{m("margin")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.group} className={cn(r.low && "bg-amber-50/60 dark:bg-amber-500/5")}>
                      <TableCell className="max-w-[12rem] font-medium sm:max-w-none">
                        <span className="block truncate">{r.group}</span>
                        {r.unknownShare > 0 ? <span className="block text-[0.6875rem] font-normal text-muted-foreground">{m("unknownShareNote", { pct: Math.round(r.unknownShare * 100) })}</span> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(r.revenue)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">{formatCurrency(r.cost)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">{formatCurrency(r.profit)}</TableCell>
                      <TableCell className="text-right">
                        {r.marginPct === null ? (
                          <span className="text-xs text-muted-foreground">{m("noCost")}</span>
                        ) : (
                          <span
                            className={cn(
                              "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              r.low ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                            )}
                          >
                            {r.marginPct}%{r.low ? ` · ${m("low")}` : ""}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">{m(by === "supplier" ? "supplierBasis" : "marginBasis")}</p>
        </>
      )}
    </div>
  );
}
