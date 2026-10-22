import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { computeLineGst } from "@/lib/gst-calculations";
import { billFactor } from "@/lib/profit-loss";
import { cn, formatCurrency } from "@/lib/utils";
import { abcSummary, classifyAbc, istDaysAgoStart, round2, type AbcClass } from "@/lib/stock-insights";
import { loadBatchCosts, loadMedicines, loadSaleLines } from "../_shared/stock-data";
import { CsvButton } from "../_shared/csv-button";
import { PillLinks } from "../_shared/pills";
import { EmptyState } from "../_shared/empty-state";

const WINDOW_DAYS = 90;
const MAX_ROWS_SHOWN = 150;

const CLASS_STYLE: Record<AbcClass, { chip: string; bar: string }> = {
  A: { chip: "bg-primary/15 text-primary", bar: "bg-primary" },
  B: { chip: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300", bar: "bg-amber-400" },
  C: { chip: "bg-muted text-muted-foreground", bar: "bg-slate-300 dark:bg-slate-600" },
};

const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;

export default async function AbcPage({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  const t = await getTranslations("Insights");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  const canCost = profile ? canViewPurchaseCost(profile.role) : false;
  const basis: "revenue" | "profit" = canCost && sp.by === "profit" ? "profit" : "revenue";
  const supabase = await createClient();

  const intro = <PageIntro title={t("abcTitle")} description={t("abcDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
        {intro}
        <EmptyState icon={<BarChart3 className="size-5" />} title={t("noStore")} />
      </div>
    );
  }

  const since = istDaysAgoStart(WINDOW_DAYS).toISOString();
  const [medsRes, linesRes, costsRes] = await Promise.all([
    loadMedicines(supabase, storeId),
    loadSaleLines(supabase, storeId, since),
    canCost ? loadBatchCosts(supabase, storeId) : Promise.resolve({ data: [], error: null as string | null }),
  ]);

  const costByBatch = new Map<number, number>();
  for (const b of costsRes.data) if (b.purchase_price != null) costByBatch.set(b.id, Number(b.purchase_price));
  const names = new Map(medsRes.data.map((m) => [m.id, m.name]));

  // Per medicine: revenue = bill value before GST (after line discount); profit = revenue - cost of every unit that left
  // the shelf (paid + free), exactly like the Gross Profit page.
  const agg = new Map<number, { revenue: number; profit: number }>();
  for (const l of linesRes.data) {
    const sale = Array.isArray(l.sales) ? l.sales[0] : l.sales;
    if (!sale) continue;
    const { lineTaxable } = computeLineGst(
      { quantity: l.quantity, unit_price: Number(l.unit_price), discount_percent: l.discount_percent, gst_percent: l.gst_percent },
      sale.sale_date,
    );
    const cost = canCost && l.batch_id != null ? (l.quantity + (l.free_quantity || 0)) * (costByBatch.get(l.batch_id) ?? 0) : 0;
    const cur = agg.get(l.medicine_id) ?? { revenue: 0, profit: 0 };
    const net = lineTaxable * billFactor(sale);
    cur.revenue += net;
    cur.profit += net - cost;
    agg.set(l.medicine_id, cur);
  }

  const items = [...agg.entries()].map(([id, v]) => ({
    id,
    name: names.get(id) ?? `#${id}`,
    value: basis === "profit" ? round2(v.profit) : round2(v.revenue),
  }));
  const { rows, total } = classifyAbc(items);
  const summary = abcSummary(rows);
  const shown = rows.slice(0, MAX_ROWS_SHOWN);
  const failed = medsRes.error || linesRes.error || costsRes.error;
  const metricLabel = basis === "profit" ? t("abcByProfit") : t("abcByRevenue");
  const basePath = "/dashboard/insights/abc";

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      {intro}
      {failed ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("loadFailed")}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {canCost ? (
          <PillLinks
            ariaLabel={t("abcBasis")}
            active={basis}
            options={[
              { value: "revenue", label: t("abcByRevenue"), href: basePath },
              { value: "profit", label: t("abcByProfit"), href: `${basePath}?by=profit` },
            ]}
          />
        ) : (
          <p className="text-xs text-muted-foreground">{t("abcRevenueOnly")}</p>
        )}
        <CsvButton
          label={t("exportCsv")}
          filename={`abc-${basis}-${WINDOW_DAYS}d.csv`}
          header={[t("colRank"), t("colMedicine"), t("colClass"), metricLabel, t("colShare"), t("colCumulative")]}
          rows={rows.map((r, i) => [i + 1, r.name, r.cls, r.value, (r.share * 100).toFixed(2), (r.cumulativeShare * 100).toFixed(2)])}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-5" />} title={t("abcNone", { n: WINDOW_DAYS })} hint={t("abcNoneHint")} />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t("abcWindow", { n: WINDOW_DAYS, basis: metricLabel, total: formatCurrency(total) })}</p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(["A", "B", "C"] as const).map((c) => (
              <div key={c} className="min-w-0 rounded-lg border border-border bg-card px-3 py-3 sm:px-4 sm:py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-bold", CLASS_STYLE[c].chip)}>{c}</span>
                  <span className="text-xs text-muted-foreground">{t(`abcRule${c}`)}</span>
                </div>
                <p className="mt-2 font-heading text-lg font-bold tabular-nums sm:text-[1.375rem]">{pct(summary[c].share)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("abcItems", { n: summary[c].count })} · {formatCurrency(summary[c].value)}
                </p>
              </div>
            ))}
          </div>

          <div role="img" aria-label={t("abcSplitAria")} className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
            {(["A", "B", "C"] as const).map((c) => (
              <div key={c} className={CLASS_STYLE[c].bar} style={{ width: `${summary[c].share * 100}%` }} />
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("abcHeading", { basis: metricLabel })}</CardTitle>
              {rows.length > shown.length ? (
                <p className="text-xs text-muted-foreground">{t("abcShowing", { shown: shown.length, total: rows.length })}</p>
              ) : null}
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>{t("colMedicine")}</TableHead>
                    <TableHead>{t("colClass")}</TableHead>
                    <TableHead className="text-right">{metricLabel}</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">{t("colShare")}</TableHead>
                    <TableHead className="hidden w-40 sm:table-cell">{t("colCumulative")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r, i) => (
                    <TableRow key={r.id}>
                      <TableCell className="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="max-w-[10rem] whitespace-normal sm:max-w-none">
                        <Link href={`/dashboard/inventory?q=${encodeURIComponent(r.name)}`} className="font-medium hover:text-primary hover:underline">
                          {r.name}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums sm:hidden">
                          {pct(r.share)} · {t("colCumulative")} {pct(r.cumulativeShare, 0)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <span className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-bold", CLASS_STYLE[r.cls].chip)}>{r.cls}</span>
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatCurrency(r.value)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">{pct(r.share, 2)}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
                            <div className={cn("h-full rounded-full", CLASS_STYLE[r.cls].bar)} style={{ width: `${r.cumulativeShare * 100}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground">{pct(r.cumulativeShare, 0)}</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
