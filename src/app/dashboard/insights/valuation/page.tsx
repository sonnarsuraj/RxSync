import Link from "next/link";
import { Wallet } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { formatCurrency } from "@/lib/utils";
import { buildValuation, type ValuationGroup } from "@/lib/stock-insights";
import { loadMedicines, loadStockBatches } from "../_shared/stock-data";
import { CsvButton } from "../_shared/csv-button";
import { EmptyState } from "../_shared/empty-state";

const GROUP_ROWS_SHOWN = 25;

function GroupCard({
  title,
  groups,
  canCost,
  labels,
}: {
  title: string;
  groups: ValuationGroup[];
  canCost: boolean;
  labels: { name: string; items: string; cost: string; selling: string; more: string };
}) {
  const shown = groups.slice(0, GROUP_ROWS_SHOWN);
  const top = Math.max(1, ...groups.map((g) => (canCost ? (g.cost ?? g.selling) : g.selling)));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{labels.name}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{labels.items}</TableHead>
              {canCost ? <TableHead className="text-right">{labels.cost}</TableHead> : null}
              <TableHead className="text-right">{labels.selling}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((g) => {
              const basis = canCost ? (g.cost ?? g.selling) : g.selling;
              return (
                <TableRow key={g.key}>
                  <TableCell className="max-w-[9rem] whitespace-normal sm:max-w-[16rem]">
                    <span className="font-medium">{g.key}</span>
                    <div className="mt-1 h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(basis / top) * 100}%` }} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground sm:hidden">{g.items} {labels.items.toLowerCase()}</p>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{g.items.toLocaleString("en-IN")}</TableCell>
                  {canCost ? <TableCell className="text-right tabular-nums">{g.cost == null ? "—" : formatCurrency(g.cost)}</TableCell> : null}
                  <TableCell className="text-right font-medium tabular-nums">{formatCurrency(g.selling)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {groups.length > shown.length ? <p className="px-4 pt-3 text-xs text-muted-foreground">{labels.more}</p> : null}
      </CardContent>
    </Card>
  );
}

export default async function ValuationPage() {
  const t = await getTranslations("Insights");
  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  const canCost = profile ? canViewPurchaseCost(profile.role) : false;
  const supabase = await createClient();

  const intro = <PageIntro title={t("valuationTitle")} description={t("valuationDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
        {intro}
        <EmptyState icon={<Wallet className="size-5" />} title={t("noStore")} />
      </div>
    );
  }

  const [medsRes, batchesRes] = await Promise.all([loadMedicines(supabase, storeId), loadStockBatches(supabase, storeId, canCost)]);
  const meds = new Map(medsRes.data.map((m) => [m.id, m]));
  const lines = batchesRes.data.flatMap((b) => {
    const m = meds.get(b.medicine_id);
    if (!m) return [];
    return [
      {
        medicineId: m.id,
        name: m.name,
        company: m.company,
        category: m.category,
        qty: b.quantity_on_hand,
        sellingPrice: Number(m.selling_price),
        purchasePrice: canCost && b.purchase_price != null ? Number(b.purchase_price) : null,
      },
    ];
  });
  const v = buildValuation(lines, 10);
  const failed = medsRes.error || batchesRes.error;
  const itemMeta = new Map(medsRes.data.map((m) => [m.id, m]));

  const groupLabels = {
    items: t("colItems"),
    cost: t("colCostValue"),
    selling: t("colSellingValue"),
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      {intro}
      {failed ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("loadFailed")}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">{t("valuationCurrentOnly")}</p>
        <CsvButton
          label={t("exportCsv")}
          filename="stock-valuation.csv"
          header={[t("colMedicine"), t("colCompany"), t("colCategory"), t("colOnHand"), ...(canCost ? [t("colCostValue")] : []), t("colSellingValue")]}
          rows={v.items.map((i) => [i.name, i.company ?? "", i.category ?? "", i.qty, ...(canCost ? [i.cost ?? ""] : []), i.selling])}
        />
      </div>

      {v.itemCount === 0 ? (
        <EmptyState icon={<Wallet className="size-5" />} title={t("valuationNone")} hint={t("valuationNoneHint")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {canCost ? <MetricCard label={t("valAtCost")} value={formatCurrency(v.totalCost ?? 0)} tone="success" hint={t("valAtCostHint")} /> : null}
            <MetricCard label={t("valAtSelling")} value={formatCurrency(v.totalSelling)} hint={t("valAtSellingHint")} />
            {canCost && v.potentialMargin != null ? <MetricCard label={t("valMargin")} value={formatCurrency(v.potentialMargin)} hint={t("valMarginHint")} /> : null}
            <MetricCard label={t("valItems")} value={v.itemCount.toLocaleString("en-IN")} hint={t("valUnits", { n: v.totalUnits.toLocaleString("en-IN") })} />
          </div>
          {!canCost ? <p className="text-xs text-muted-foreground">{t("costHidden")}</p> : null}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <GroupCard
              title={t("byCategory")}
              groups={v.byCategory}
              canCost={canCost}
              labels={{ ...groupLabels, name: t("colCategory"), more: t("moreInCsv", { n: v.byCategory.length - GROUP_ROWS_SHOWN }) }}
            />
            <GroupCard
              title={t("byCompany")}
              groups={v.byCompany}
              canCost={canCost}
              labels={{ ...groupLabels, name: t("colCompany"), more: t("moreInCsv", { n: v.byCompany.length - GROUP_ROWS_SHOWN }) }}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("topItems")}</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colMedicine")}</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">{t("colOnHand")}</TableHead>
                    {canCost ? <TableHead className="text-right">{t("colCostValue")}</TableHead> : null}
                    <TableHead className="text-right">{t("colSellingValue")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {v.top.map((i) => (
                    <TableRow key={i.medicineId}>
                      <TableCell className="max-w-[10rem] whitespace-normal sm:max-w-none">
                        <Link href={`/dashboard/inventory?q=${encodeURIComponent(i.name)}`} className="font-medium hover:text-primary hover:underline">
                          {i.name}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          <span className="sm:hidden">
                            {i.qty.toLocaleString("en-IN")} {itemMeta.get(i.medicineId)?.unit_label || "unit"}
                            {i.company ? " · " : ""}
                          </span>
                          {i.company ?? ""}
                        </p>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {i.qty.toLocaleString("en-IN")} <span className="text-xs text-muted-foreground">{itemMeta.get(i.medicineId)?.unit_label || "unit"}</span>
                      </TableCell>
                      {canCost ? <TableCell className="text-right tabular-nums">{i.cost == null ? "—" : formatCurrency(i.cost)}</TableCell> : null}
                      <TableCell className="text-right font-medium tabular-nums">{formatCurrency(i.selling)}</TableCell>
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
