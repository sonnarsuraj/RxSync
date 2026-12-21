import Link from "next/link";
import { Percent } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { buildExpiryMarkdown, istDateKey } from "@/lib/stock-insights";
import { loadMedicines, loadStockBatches } from "../_shared/stock-data";
import { CsvButton } from "../_shared/csv-button";
import { EmptyState } from "../_shared/empty-state";

const MAX_DAYS = 120;
const DAY_MS = 86_400_000;

const TIER_STYLE: Record<number, string> = {
  40: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300",
  25: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  15: "bg-primary/15 text-primary",
  10: "bg-muted text-muted-foreground",
};

export default async function ExpiryMarkdownPage() {
  const t = await getTranslations("Insights");
  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  const canCost = profile ? canViewPurchaseCost(profile.role) : false;
  const supabase = await createClient();

  const intro = <PageIntro title={t("expiryMarkdownTitle")} description={t("expiryMarkdownDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
        {intro}
        <EmptyState icon={<Percent className="size-5" />} title={t("noStore")} />
      </div>
    );
  }

  const now = new Date();
  const todayKey = istDateKey(now);
  const toKey = new Date(Date.parse(`${todayKey}T00:00:00Z`) + MAX_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [medsRes, batchesRes] = await Promise.all([
    loadMedicines(supabase, storeId),
    loadStockBatches(supabase, storeId, canCost, { from: todayKey, to: toKey }),
  ]);
  const meds = new Map(medsRes.data.map((m) => [m.id, m]));
  const result = buildExpiryMarkdown(
    batchesRes.data.flatMap((b) => {
      const m = meds.get(b.medicine_id);
      if (!m) return [];
      return [
        {
          batchId: b.id,
          medicineId: m.id,
          name: m.name,
          batchNo: b.batch_no,
          expiry: b.expiry_date,
          qty: b.quantity_on_hand,
          sellingPrice: Number(m.selling_price),
          cost: canCost && b.purchase_price != null ? Number(b.purchase_price) : null,
        },
      ];
    }),
    now,
  );
  const rows = result.rows;
  const failed = medsRes.error || batchesRes.error;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      {intro}
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
        {t("markdownSuggestionsOnly")}
      </p>
      {failed ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("loadFailed")}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">{t("markdownTiers")}</p>
        <CsvButton
          label={t("exportCsv")}
          filename="expiry-markdown-suggestions.csv"
          header={[
            t("colMedicine"),
            t("colBatch"),
            t("colExpiry"),
            t("colDaysLeft"),
            t("colOnHand"),
            t("colShelfPrice"),
            ...(canCost ? [t("colCostPrice")] : []),
            t("colDiscount"),
            t("colSuggested"),
            t("colRecovery"),
            t("colNote"),
          ]}
          rows={rows.map((r) => [
            r.name,
            r.batchNo,
            r.expiry,
            r.daysLeft,
            r.qty,
            r.sellingPrice,
            ...(canCost ? [r.cost ?? ""] : []),
            r.effectivePct,
            r.suggestedPrice,
            r.recovery,
            r.costFloor === "applied" ? t("atCostFloor") : r.costFloor === "unknown" ? t("checkCost") : "",
          ])}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label={t("recoveryValue")} value={formatCurrency(result.totalRecovery)} tone="success" hint={t("recoveryHint")} />
        <MetricCard label={t("fullShelfValue")} value={formatCurrency(result.totalAtSelling)} hint={t("fullShelfHint")} />
        {canCost && result.totalAtCost != null ? (
          <MetricCard label={t("costAtRisk")} value={formatCurrency(result.totalAtCost)} tone="warning" hint={t("costAtRiskHint")} />
        ) : (
          <MetricCard label={t("costAtRisk")} value="—" hint={t("costHiddenShort")} />
        )}
        <MetricCard label={t("batchesFlagged")} value={rows.length} hint={t("unitsCount", { n: result.units.toLocaleString("en-IN") })} />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Percent className="size-5" />} title={t("markdownNone")} hint={t("markdownNoneHint")} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("markdownHeading")}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colMedicine")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("colExpiry")}</TableHead>
                  <TableHead className="hidden text-right @3xl/table:table-cell">{t("colOnHand")}</TableHead>
                  <TableHead className="hidden text-right @3xl/table:table-cell">{t("colShelfPrice")}</TableHead>
                  <TableHead className="text-right">{t("colSuggested")}</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">{t("colRecovery")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.batchId}>
                    <TableCell className="max-w-[11rem] whitespace-normal sm:max-w-none">
                      <Link href={`/dashboard/inventory?q=${encodeURIComponent(r.name)}`} className="font-medium hover:text-primary hover:underline">
                        {r.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t("batchNo", { no: r.batchNo })}
                        <span className="sm:hidden"> · {t("daysLeftShort", { n: r.daysLeft })} · {r.qty.toLocaleString("en-IN")}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums sm:hidden">
                        {t("recoveryShort", { amount: formatCurrency(r.recovery) })}
                      </p>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className="tabular-nums">{formatDate(r.expiry)}</span>
                      <p className="text-xs text-muted-foreground">{t("daysLeftShort", { n: r.daysLeft })}</p>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums @3xl/table:table-cell">{r.qty.toLocaleString("en-IN")}</TableCell>
                    <TableCell className="hidden text-right tabular-nums @3xl/table:table-cell">{formatCurrency(r.sellingPrice)}</TableCell>
                    <TableCell className="text-right">
                      <p className="font-medium tabular-nums">{formatCurrency(r.suggestedPrice)}</p>
                      <div className="mt-0.5 flex flex-wrap items-center justify-end gap-1">
                        <span className={cn("inline-flex whitespace-nowrap rounded-full px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums", TIER_STYLE[r.tierPct])}>
                          {r.costFloor === "applied" ? `${r.effectivePct}%` : `${r.tierPct}%`} {t("off")}
                        </span>
                        {r.costFloor === "applied" ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">{t("atCostFloor")}</span>
                        ) : null}
                        {r.costFloor === "unknown" ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">{t("checkCost")}</span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right font-medium tabular-nums sm:table-cell">{formatCurrency(r.recovery)}</TableCell>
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
