import { getTranslations } from "next-intl/server";
import { Truck } from "lucide-react";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { SupplierRowActions } from "./supplier-row-actions";
import { PageIntro } from "@/components/page-intro";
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
import { formatOptionalText } from "@/lib/utils";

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
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<Truck className="h-5 w-5" />}
        action={canEdit ? <SupplierFormDialog trigger={<Button>{t("addSupplier")}</Button>} /> : null}
      />

      <Card className="section-panel border-0">
        <CardHeader className="soft-divider flex flex-row items-center justify-between pb-4">
          <CardTitle className="text-base">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {suppliers && suppliers.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("contactPerson")}</TableHead>
                  <TableHead>{t("phone")}</TableHead>
                  <TableHead>{t("gstNo")}</TableHead>
                  {canEdit ? <TableHead className="sticky right-0 bg-card" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">{supplier.name}</TableCell>
                    <TableCell>{formatOptionalText(supplier.contact_person)}</TableCell>
                    <TableCell>{formatOptionalText(supplier.phone)}</TableCell>
                    <TableCell>{formatOptionalText(supplier.gst_no)}</TableCell>
                    {canEdit ? (
                      <TableCell className="sticky right-0 bg-card">
                        <SupplierRowActions supplier={supplier} />
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/70 bg-white/75 shadow-inner">
                <Truck className="h-10 w-10 text-primary/80" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noSuppliersYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
