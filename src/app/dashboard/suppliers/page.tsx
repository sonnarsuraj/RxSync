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
import { Button } from "@/components/ui/button";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { SupplierRowActions } from "./supplier-row-actions";

export default async function SuppliersPage() {
  const t = await getTranslations("Suppliers");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("id, name, contact_person, phone, gst_no, address")
    .order("name");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canEdit ? (
          <SupplierFormDialog trigger={<Button>{t("addSupplier")}</Button>} />
        ) : null}
      </div>

      {suppliers && suppliers.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("contactPerson")}</TableHead>
              <TableHead>{t("phone")}</TableHead>
              <TableHead>{t("gstNo")}</TableHead>
              {canEdit ? (
                <TableHead className="sticky right-0 w-10 bg-background" />
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.map((supplier) => (
              <TableRow key={supplier.id}>
                <TableCell className="font-medium">{supplier.name}</TableCell>
                <TableCell>{supplier.contact_person}</TableCell>
                <TableCell>{supplier.phone}</TableCell>
                <TableCell>{supplier.gst_no}</TableCell>
                {canEdit ? (
                  <TableCell className="sticky right-0 bg-background">
                    <SupplierRowActions supplier={supplier} />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noSuppliersYet")}</p>
      )}
    </div>
  );
}
