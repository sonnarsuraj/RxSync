import { getTranslations } from "next-intl/server";
import { Package, Plus } from "lucide-react";
import { InventorySearch } from "./inventory-search";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { MedicineRowActions } from "./medicine-row-actions";
import { ImportMedicinesDialog } from "./import-medicines-dialog";
import { ExportInventory } from "./export-inventory";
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
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const t = await getTranslations("Inventory");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  let query = supabase
    .from("medicines")
    .select(
      // metadata_needs_review intentionally NOT selected here — the migration
      // adding that column isn't live yet (verified via direct DB check); an
      // unknown column in a select() fails the whole query, which would make
      // this list render empty for every store. Re-add once pushed.
      "id, name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, secondary_pack_size, secondary_unit_label, selling_price, barcode, reorder_level, prescription_required, medicine_batches(quantity_on_hand)",
    )
    .eq("is_active", true)
    .order("name");

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  if (q) {
    query = query.ilike("name", `%${q}%`);
  }

  const { data: medicines } = await query;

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

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          canEdit ? (
            <>
              <ImportMedicinesDialog trigger={<Button variant="outline">{t("importMedicines")}</Button>} />
              <MedicineFormDialog trigger={<Button>{t("addMedicine")}</Button>} />
            </>
          ) : null
        }
      />

      {!q ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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
        <CardHeader className="flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">{t("title")}</CardTitle>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="sm:w-80">
              <InventorySearch initialQuery={q ?? ""} />
            </div>
            <ExportInventory medicines={medicines ?? []} />
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {medicines && medicines.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("company")}</TableHead>
                  <TableHead>{t("stock")}</TableHead>
                  <TableHead>{t("sellingPrice")}</TableHead>
                  <TableHead />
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
                      <TableCell className="font-medium">
                        <div>{medicine.name}</div>
                        {medicine.generic_name ? (
                          <div className="text-xs text-muted-foreground">{medicine.generic_name}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatOptionalText(medicine.company)}</TableCell>
                      <TableCell>
                        {totalStock} {medicine.unit_label}
                      </TableCell>
                      <TableCell>{formatCurrency(medicine.selling_price)}</TableCell>
                      <TableCell className="flex gap-1">
                        {isLowStock ? <Badge variant="warning">{t("lowStock")}</Badge> : null}
                        {medicine.prescription_required ? (
                          <Badge variant="secondary">{t("rxRequired")}</Badge>
                        ) : null}
                        {/* "Auto-filled" review badge re-added here once metadata_needs_review
                            is selected above (see comment there) */}
                      </TableCell>
                      <TableCell className="sm:sticky sm:right-0 bg-card">
                        <MedicineRowActions medicine={medicine} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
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

      {canEdit && (
        <div className="sm:hidden fixed bottom-20 right-4 z-40">
          <MedicineFormDialog
            trigger={
              <Button
                size="icon"
                className="h-14 w-14 rounded-full shadow-lg transition-transform active:scale-95 animate-in slide-in-from-bottom-6"
              >
                <Plus className="h-6 w-6" />
                <span className="sr-only">{t("addMedicine")}</span>
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}
