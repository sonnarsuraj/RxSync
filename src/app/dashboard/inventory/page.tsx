import { getTranslations } from "next-intl/server";
import { Package, AlertTriangle, Stethoscope } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { MedicineRowActions } from "./medicine-row-actions";
import { InventorySearch } from "./inventory-search";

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
      "id, name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, selling_price, barcode, reorder_level, prescription_required, medicine_batches(quantity_on_hand)",
    )
    .eq("is_active", true)
    .order("name");

  if (q) {
    query = query.ilike("name", `%${q}%`);
  }

  const { data: medicines } = await query;

  const totalMedicines = medicines?.length ?? 0;
  const lowStockCount =
    medicines?.filter((m) => {
      const totalStock = m.medicine_batches.reduce((sum, b) => sum + b.quantity_on_hand, 0);
      return totalStock <= m.reorder_level;
    }).length ?? 0;
  const rxRequiredCount = medicines?.filter((m) => m.prescription_required).length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-8 shadow-sm">
        <div className="relative z-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-3xl font-bold tracking-tight text-transparent">
              {t("title")}
            </h1>
            <p className="mt-2 max-w-xl text-lg text-muted-foreground">{t("subtitle")}</p>
          </div>
          {canEdit ? (
            <div className="flex-shrink-0">
              <MedicineFormDialog trigger={<Button>{t("addMedicine")}</Button>} />
            </div>
          ) : null}
        </div>
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      {!q ? (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("title")}
              </CardTitle>
              <Package className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">{totalMedicines}</div>
            </CardContent>
          </Card>
          <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("lowStock")}
              </CardTitle>
              <AlertTriangle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">{lowStockCount}</div>
            </CardContent>
          </Card>
          <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("rxRequired")}
              </CardTitle>
              <Stethoscope className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">{rxRequiredCount}</div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-primary/5 bg-card text-card-foreground shadow-sm">
        <div className="flex flex-col gap-4 border-b bg-muted/30 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center">
            <Package className="mr-3 h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">{t("title")}</h2>
          </div>
          <div className="sm:w-72">
            <InventorySearch initialQuery={q ?? ""} />
          </div>
        </div>

        {medicines && medicines.length > 0 ? (
          <Table>
            <TableHeader className="bg-muted/10">
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("company")}</TableHead>
                <TableHead>{t("stock")}</TableHead>
                <TableHead>{t("sellingPrice")}</TableHead>
                <TableHead />
                <TableHead className="sticky right-0 w-10 bg-background" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {medicines.map((medicine) => {
                const totalStock = medicine.medicine_batches.reduce(
                  (sum, b) => sum + b.quantity_on_hand,
                  0,
                );
                const isLowStock = totalStock <= medicine.reorder_level;

                return (
                  <TableRow key={medicine.id}>
                    <TableCell className="font-medium">
                      {medicine.name}
                      {medicine.generic_name ? (
                        <div className="text-xs text-muted-foreground">
                          {medicine.generic_name}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>{medicine.company}</TableCell>
                    <TableCell>
                      {totalStock} {medicine.unit_label}
                    </TableCell>
                    <TableCell>₹{medicine.selling_price}</TableCell>
                    <TableCell className="flex gap-1">
                      {isLowStock ? (
                        <Badge variant="destructive">{t("lowStock")}</Badge>
                      ) : null}
                      {medicine.prescription_required ? (
                        <Badge variant="secondary">{t("rxRequired")}</Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="sticky right-0 bg-background">
                      <MedicineRowActions medicine={medicine} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 bg-muted/10 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-primary/10 bg-primary/10 shadow-inner">
              <Package className="h-10 w-10 text-primary/80" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {q ? t("noResults") : t("noMedicinesYet")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
