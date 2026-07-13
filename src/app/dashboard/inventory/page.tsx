import { getTranslations } from "next-intl/server";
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
import { Input } from "@/components/ui/input";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { MedicineRowActions } from "./medicine-row-actions";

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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canEdit ? (
          <MedicineFormDialog trigger={<Button>{t("addMedicine")}</Button>} />
        ) : null}
      </div>

      <form className="max-w-sm">
        <Input type="search" name="q" placeholder={t("searchPlaceholder")} defaultValue={q} />
      </form>

      {medicines && medicines.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("company")}</TableHead>
              <TableHead>{t("stock")}</TableHead>
              <TableHead>{t("sellingPrice")}</TableHead>
              <TableHead />
              <TableHead className="w-10" />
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
                  <TableCell>
                    <MedicineRowActions medicine={medicine} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">
          {q ? t("noResults") : t("noMedicinesYet")}
        </p>
      )}
    </div>
  );
}
