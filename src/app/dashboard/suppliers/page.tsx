import { getTranslations } from "next-intl/server";
import { Truck } from "lucide-react";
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
              <SupplierFormDialog trigger={<Button>{t("addSupplier")}</Button>} />
            </div>
          ) : null}
        </div>
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-primary/5 bg-card text-card-foreground shadow-sm">
        <div className="flex items-center border-b bg-muted/30 px-6 py-5">
          <Truck className="mr-3 h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{t("title")}</h2>
        </div>

        {suppliers && suppliers.length > 0 ? (
          <Table>
            <TableHeader className="bg-muted/10">
              <TableRow className="hover:bg-transparent">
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
          <div className="flex flex-col items-center justify-center gap-4 bg-muted/10 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-primary/10 bg-primary/10 shadow-inner">
              <Truck className="h-10 w-10 text-primary/80" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">{t("noSuppliersYet")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
