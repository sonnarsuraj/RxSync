import Link from "next/link";
import { PackageX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost, canEditInventory } from "@/lib/auth/get-profile";
import { formatCurrency, formatDate } from "@/lib/utils";
import { buildDeadStock, istDaysAgoStart } from "@/lib/stock-insights";
import { fetchAllParallel, chunk } from "../_shared/fetch";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadMedicines, loadStockBatches } from "../_shared/stock-data";
import { CsvButton } from "../_shared/csv-button";
import { PillLinks } from "../_shared/pills";
import { EmptyState } from "../_shared/empty-state";

const DAY_OPTIONS = [30, 60, 90] as const;
const LOOKBACK_DAYS = 365;

type Page<T> = { data: T[] | null; error: { message: string } | null };
type Count = { count: number | null; error: { message: string } | null };

export default async function DeadStockPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const t = await getTranslations("Insights");
  const tReturn = await getTranslations("SupplierReturn");
  const sp = await searchParams;
  const parsed = Number(sp.days);
  const days = (DAY_OPTIONS as readonly number[]).includes(parsed) ? parsed : 60;

  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  const canCost = profile ? canViewPurchaseCost(profile.role) : false;
  const supabase = await createClient();

  const intro = <PageIntro title={t("deadStockTitle")} description={t("deadStockDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
        {intro}
        <EmptyState icon={<PackageX className="size-5" />} title={t("noStore")} />
      </div>
    );
  }

  const now = new Date();
  const windowStart = istDaysAgoStart(days, now).toISOString();
  const lookbackStart = istDaysAgoStart(LOOKBACK_DAYS, now).toISOString();

  const recentBase = (opts?: { count: "exact"; head: true }) =>
    supabase
      .from("sale_items")
      .select("id, medicine_id, sales!inner(sale_date, status, store_id)", opts)
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", windowStart);

  const [medsRes, batchesRes, recentRes] = await Promise.all([
    loadMedicines(supabase, storeId),
    loadStockBatches(supabase, storeId, canCost),
    // Medicines that DID sell inside the window (just the id, so the payload stays small).
    fetchAllParallel<{ medicine_id: number }>(
      () => recentBase({ count: "exact", head: true }) as unknown as PromiseLike<Count>,
      (from, to) => recentBase().order("id").range(from, to) as unknown as PromiseLike<Page<{ medicine_id: number }>>,
    ),
  ]);

  const soldRecently = new Set(recentRes.data.map((r) => r.medicine_id));
  const stocked = new Set(batchesRes.data.map((b) => b.medicine_id));
  const candidates = [...stocked].filter((id) => !soldRecently.has(id));

  // For the dead candidates only: when did each last sell (inside the 12-month look-back, before the window)?
  const lastSold = new Map<number, string>();
  await Promise.all(
    chunk(candidates, 150).map(async (ids) => {
      // Paged: a plain .limit() stops at 1,000 rows, which could hide a medicine's real last sale date.
      const { data } = await fetchAllRows<{ medicine_id: number; sales: { sale_date: string } | { sale_date: string }[] }>((from, to) =>
        supabase
          .from("sale_items")
          .select("id, medicine_id, sales!inner(sale_date, status, store_id)")
          .in("medicine_id", ids)
          .eq("sales.store_id", storeId)
          .eq("sales.status", "completed")
          .gte("sales.sale_date", lookbackStart)
          .lt("sales.sale_date", windowStart)
          .order("id", { ascending: false })
          .range(from, to)
          .returns<{ medicine_id: number; sales: { sale_date: string } | { sale_date: string }[] }[]>(),
      );
      for (const r of data ?? []) {
        const sale = Array.isArray(r.sales) ? r.sales[0] : r.sales;
        if (!sale) continue;
        const prev = lastSold.get(r.medicine_id);
        if (!prev || sale.sale_date > prev) lastSold.set(r.medicine_id, sale.sale_date);
      }
    }),
  );

  const result = buildDeadStock({
    medicines: medsRes.data.map((m) => ({ id: m.id, name: m.name, selling_price: Number(m.selling_price), unit_label: m.unit_label, company: m.company })),
    batches: batchesRes.data.map((b) => ({ medicine_id: b.medicine_id, quantity_on_hand: b.quantity_on_hand, purchase_price: canCost ? (b.purchase_price ?? null) : null })),
    lastSoldByMedicine: lastSold,
    soldRecently,
    days,
    useCost: canCost,
    now,
  });
  const failed = medsRes.error || batchesRes.error || recentRes.error;
  const valueLabel = canCost ? t("valueAtCost") : t("valueAtPrice");
  const rows = result.rows;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      {intro}
      {failed ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("loadFailed")}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PillLinks
          ariaLabel={t("idleWindow")}
          active={String(days)}
          options={DAY_OPTIONS.map((d) => ({ value: String(d), label: t("daysShort", { n: d }), href: `/dashboard/insights/dead-stock?days=${d}` }))}
        />
        <div className="flex flex-wrap items-center gap-2">
          {profile && canEditInventory(profile.role) && rows.length > 0 ? (
            <Link
              href="/dashboard/suppliers/return"
              className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-medium transition-colors hover:bg-accent"
            >
              {tReturn("title")}
            </Link>
          ) : null}
          <CsvButton
            label={t("exportCsv")}
            filename={`dead-stock-${days}d.csv`}
            header={[t("colMedicine"), t("colOnHand"), t("colLastSold"), t("colIdleDays"), canCost ? t("colCostValue") : t("colSellingValue")]}
            rows={rows.map((r) => [r.name, r.onHand, r.lastSold ?? "", r.idleDays ?? "", r.value])}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricCard label={t("tiedUp")} value={formatCurrency(result.totalValue)} tone="warning" hint={valueLabel} />
        <MetricCard label={t("deadItems")} value={rows.length} hint={t("noSaleIn", { n: days })} />
        <MetricCard label={t("deadUnits")} value={result.totalUnits.toLocaleString("en-IN")} />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<PackageX className="size-5" />} title={t("deadNone", { n: days })} hint={t("deadNoneHint")} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("deadHeading", { n: days })}</CardTitle>
            <p className="text-xs text-muted-foreground">{t("deadTiedLine", { amount: formatCurrency(result.totalValue), basis: valueLabel })}</p>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colMedicine")}</TableHead>
                  <TableHead className="text-right">{t("colOnHand")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("colLastSold")}</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">{t("colIdleDays")}</TableHead>
                  <TableHead className="text-right">{t("colValue")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-[12rem] whitespace-normal sm:max-w-none">
                      <Link href={`/dashboard/inventory?q=${encodeURIComponent(r.name)}`} className="font-medium hover:text-primary hover:underline">
                        {r.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted-foreground sm:hidden">
                        {r.lastSold ? t("soldOnIdle", { date: formatDate(r.lastSold), n: r.idleDays ?? 0 }) : t("noSaleLookback")}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.onHand.toLocaleString("en-IN")} <span className="text-xs text-muted-foreground">{r.unit}</span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{r.lastSold ? formatDate(r.lastSold) : t("noSaleLookback")}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{r.idleDays ?? "—"}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(r.value)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
