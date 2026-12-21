import { getTranslations } from "next-intl/server";
import { ClipboardCheck, Package, Tags } from "lucide-react";
import { InventorySearch } from "./inventory-search";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { MedicineRowActions } from "./medicine-row-actions";
import { ImportMedicinesDialog } from "./import-medicines-dialog";
import { SuggestReorderDialog } from "./suggest-reorder-dialog";
import { ExportInventory } from "./export-inventory";
import { BulkActionBar, BulkSelectionProvider, RowSelectCheckbox, SelectAllCheckbox } from "./bulk-selection";
import { InactiveMedicineActions } from "./inactive-medicine-actions";
import { TidyCompaniesDialog } from "./tidy-companies-dialog";
import { loadStoreCompanies } from "@/lib/store-companies";
import { findDuplicateGroups } from "@/lib/company-names";
import Link from "next/link";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatOptionalText } from "@/lib/utils";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; show?: string }>;
}) {
  const { q, show } = await searchParams;
  // ?show=inactive lists deactivated medicines (with Reactivate/Merge)
  // instead of the live catalog.
  const showInactive = show === "inactive";
  const t = await getTranslations("Inventory");
  const tc = await getTranslations("Corrections");
  const tCount = await getTranslations("StockCount");
  const tLabels = await getTranslations("Labels");
  const tGst = await getTranslations("GstCheck");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;
  const bulkEnabled = canEdit && !showInactive;

  const supabase = await createClient();
  let query = supabase
    .from("medicines")
    .select(
      "id, name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, secondary_pack_size, secondary_unit_label, selling_price, barcode, rack_location, reorder_level, prescription_required, drug_schedule, metadata_needs_review, medicine_batches(quantity_on_hand)",
    )
    .eq("is_active", !showInactive)
    .order("name");

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  if (q) {
    // Name OR barcode OR rack, so a scanner (or the camera button) typing a barcode into the
    // search box finds the medicine. Commas/parens/wildcards would be parsed as
    // PostgREST filter syntax inside .or(...), hence stripped.
    const term = q.replace(/[,()%*\\]/g, " ").trim();
    if (term) query = query.or(`name.ilike.%${term}%,barcode.ilike.%${term}%,rack_location.ilike.%${term}%`);
  }

  const { data: medicines } = await query;

  // Medicines saved at 0% GST although their HSN says "medicine" (3003/3004): almost always a bulk import
  // from a file with no GST column. Bills use the rate stored on the medicine, so this means no GST on bills.
  let gstReviewCount = 0;
  if (canEdit && !q && !showInactive && profile?.store_id) {
    const { count } = await supabase
      .from("medicines")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .eq("store_id", profile.store_id)
      .eq("gst_percent", 0)
      .or("hsn_code.like.3003*,hsn_code.like.3004*");
    gstReviewCount = count ?? 0;
  }

  // A brand-new store that loaded its medicines but no stock cannot bill anything yet: show the way forward, but only
  // until its first sale so an established store is never nagged about items it simply sold out of.
  let needsOpeningStock = false;
  if (canEdit && !q && !showInactive && profile?.store_id && (medicines?.length ?? 0) > 0) {
    const { count: saleCount } = await supabase.from("sales").select("id", { count: "exact", head: true }).eq("store_id", profile.store_id);
    if ((saleCount ?? 0) === 0) {
      // Exact, from the batches already loaded with each medicine: any medicine with nothing on hand.
      needsOpeningStock = (medicines ?? []).some((m) => m.medicine_batches.reduce((sum, b) => sum + b.quantity_on_hand, 0) <= 0);
    }
  }

  const totalMedicines = medicines?.length ?? 0;
  const lowStockCount =
    medicines?.filter((medicine) => {
      const totalStock = medicine.medicine_batches.reduce(
        (sum, batch) => sum + batch.quantity_on_hand,
        0,
      );
      return totalStock <= medicine.reorder_level;
    }).length ?? 0;
  const rxRequiredCount = medicines?.filter((medicine) => medicine.prescription_required).length ?? 0;

  // One company saved under several spellings splits the company-wise report: say so (only when it happens) and offer
  // the tidy-up. Editors only, on the plain list (not while searching).
  const duplicateCompanyGroups =
    canEdit && !q && !showInactive && profile?.store_id ? findDuplicateGroups(await loadStoreCompanies(supabase, profile.store_id)).length : 0;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          canEdit ? (
            // Phones: a tidy 2x2 grid (primary action first, labels truncate instead of wrapping); sm+: one row as before.
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end [&>*]:min-w-0 max-sm:[&>*]:w-full">
              <Button variant="outline" render={<Link href="/dashboard/inventory/stock-count" />} nativeButton={false} className="gap-1.5 max-sm:order-3">
                <ClipboardCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">{tCount("title")}</span>
              </Button>
              <Button variant="outline" render={<Link href="/dashboard/inventory/labels" />} nativeButton={false} className="gap-1.5 max-sm:order-4">
                <Tags className="h-4 w-4 shrink-0" />
                <span className="truncate">{tLabels("title")}</span>
              </Button>
              <SuggestReorderDialog trigger={<Button variant="outline" className="max-sm:order-5"><span className="truncate">{t("reorderButton")}</span></Button>} />
              <ImportMedicinesDialog trigger={<Button variant="outline" className="max-sm:order-2"><span className="truncate">{t("importMedicines")}</span></Button>} />
              <MedicineFormDialog trigger={<Button className="max-sm:order-1"><span className="truncate">{t("addMedicine")}</span></Button>} />
            </div>
          ) : null
        }
      />

      {duplicateCompanyGroups > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          <p className="min-w-0">{t("tidyBanner", { count: duplicateCompanyGroups })}</p>
          <TidyCompaniesDialog trigger={<Button size="sm" variant="outline" className="shrink-0 bg-card">{t("tidyOpen")}</Button>} />
        </div>
      ) : null}

      {needsOpeningStock ? (
        <Link
          href="/dashboard/inventory/opening-stock"
          className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm transition-colors hover:bg-primary/10 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
        >
          <span className="min-w-0">
            <span className="line-clamp-2 block font-semibold">{t("openingBannerTitle")}</span>
            <span className="line-clamp-2 block text-xs text-muted-foreground">{t("openingBannerText")}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-primary">{t("openingBannerAction")} →</span>
        </Link>
      ) : null}

      {gstReviewCount > 0 ? (
        <Link
          href="/dashboard/inventory/gst-check"
          className="flex flex-col gap-2 rounded-xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-3 text-sm transition-colors hover:bg-amber-200 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
        >
          <span className="min-w-0">
            <span className="line-clamp-2 block font-semibold">{tGst("bannerTitle", { count: gstReviewCount })}</span>
            <span className="line-clamp-2 block text-xs text-muted-foreground">{tGst("bannerText")}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-primary">{tGst("bannerAction")} →</span>
        </Link>
      ) : null}

      {!q && !showInactive ? (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <MetricCard
          label={t("title")}
          value={totalMedicines}
          hint={t("metricInventoryHint")}
        />
        <MetricCard
          label={t("lowStock")}
          value={lowStockCount}
          hint={t("metricLowStockHint")}
          tone="warning"
        />
        <MetricCard
          label={t("rxRequired")}
          value={rxRequiredCount}
          hint={t("metricRxHint")}
          tone="warning"
        />
        </div>
      ) : null}

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <CardTitle className="text-base">{showInactive ? tc("inactiveMedicines") : t("title")}</CardTitle>
            <Link
              href={showInactive ? "/dashboard/inventory" : "/dashboard/inventory?show=inactive"}
              className="text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {showInactive ? tc("showActive") : tc("showInactive")}
            </Link>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 @3xl/card-header:w-auto">
            <div className="w-full @3xl/card-header:w-80">
              <InventorySearch initialQuery={q ?? ""} />
            </div>
            <ExportInventory medicines={medicines ?? []} />
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {medicines && medicines.length > 0 ? (
            <BulkSelectionProvider allIds={bulkEnabled ? medicines.map((m) => m.id) : []}>
            {bulkEnabled ? <BulkActionBar /> : null}
            <Table>
              <TableHeader>
                <TableRow>
                  {bulkEnabled ? (
                    <TableHead className="w-8">
                      <SelectAllCheckbox />
                    </TableHead>
                  ) : null}
                  <TableHead>{t("name")}</TableHead>
                  <TableHead className="hidden @3xl/table:table-cell">{t("company")}</TableHead>
                  <TableHead className="hidden @4xl/table:table-cell">{t("rackColumn")}</TableHead>
                  <TableHead>{t("stock")}</TableHead>
                  <TableHead className="hidden @3xl/table:table-cell">{t("sellingPrice")}</TableHead>
                  <TableHead className="hidden @3xl/table:table-cell" />
                  <TableHead className="sm:sticky sm:right-0 bg-card" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {medicines.map((medicine) => {
                  const totalStock = medicine.medicine_batches.reduce(
                    (sum, batch) => sum + batch.quantity_on_hand,
                    0,
                  );
                  const isLowStock = totalStock <= medicine.reorder_level;

                  return (
                    <TableRow key={medicine.id}>
                      {bulkEnabled ? (
                        <TableCell className="w-8">
                          <RowSelectCheckbox id={medicine.id} label={medicine.name} />
                        </TableCell>
                      ) : null}
                      <TableCell className="font-medium">
                        <div>{medicine.name}</div>
                        {medicine.generic_name ? (
                          <div className="text-xs text-muted-foreground">{medicine.generic_name}</div>
                        ) : null}
                        {/* Phones and tablets: company + status badges live under the name (their columns are hidden). */}
                        <div className="mt-1 flex flex-wrap items-center gap-1 @3xl/table:hidden">
                          <span className="text-xs font-medium text-foreground">{formatCurrency(medicine.selling_price)}</span>
                          {medicine.company ? <span className="text-xs text-muted-foreground">· {medicine.company}</span> : null}
                          {medicine.rack_location ? <span className="text-xs text-muted-foreground">· {t("rackColumn")} {medicine.rack_location}</span> : null}
                          {isLowStock ? <Badge variant="warning">{t("lowStock")}</Badge> : null}
                          {medicine.prescription_required ? <Badge variant="secondary">{t("rxRequired")}</Badge> : null}
                          {medicine.drug_schedule ? <Badge variant="warning">{medicine.drug_schedule === "NDPS" ? "NDPS" : `Sch ${medicine.drug_schedule}`}</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden @3xl/table:table-cell">{formatOptionalText(medicine.company)}</TableCell>
                      <TableCell className="hidden @4xl/table:table-cell">{formatOptionalText(medicine.rack_location)}</TableCell>
                      <TableCell>
                        {totalStock} {medicine.unit_label}
                      </TableCell>
                      <TableCell className="hidden @3xl/table:table-cell">{formatCurrency(medicine.selling_price)}</TableCell>
                      <TableCell className="hidden gap-1 @3xl/table:flex">
                        {isLowStock ? <Badge variant="warning">{t("lowStock")}</Badge> : null}
                        {medicine.prescription_required ? (
                          <Badge variant="secondary">{t("rxRequired")}</Badge>
                        ) : null}
                        {medicine.drug_schedule ? <Badge variant="warning">{medicine.drug_schedule === "NDPS" ? "NDPS" : `Sch ${medicine.drug_schedule}`}</Badge> : null}
                        {medicine.metadata_needs_review ? (
                          <Badge variant="outline" title={t("metadataNeedsReviewHint")}>
                            {t("metadataNeedsReview")}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="sm:sticky sm:right-0 bg-card">
                        {showInactive ? (
                          canEdit ? (
                            <InactiveMedicineActions medicineId={medicine.id} medicineName={medicine.name} />
                          ) : null
                        ) : (
                          <MedicineRowActions medicine={medicine} canEdit={canEdit} />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </BulkSelectionProvider>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                <Package className="h-10 w-10 text-muted-foreground" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                {q ? t("noResults") : t("noMedicinesYet")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
