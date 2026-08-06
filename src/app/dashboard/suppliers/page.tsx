import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Truck } from "lucide-react";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { SupplierRowActions } from "./supplier-row-actions";
import { RecordSupplierPaymentDialog } from "./record-supplier-payment-dialog";
import { Banknote } from "lucide-react";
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
import { cn, formatCurrency, formatOptionalText } from "@/lib/utils";

export default async function SuppliersPage() {
  const t = await getTranslations("Suppliers");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  let query = supabase
    .from("suppliers")
    .select("id, name, contact_person, phone, gst_no, address, payable_balance")
    .order("name");

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  const { data: suppliers } = await query;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={canEdit ? <SupplierFormDialog trigger={<Button>{t("addSupplier")}</Button>} /> : null}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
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
                  <TableHead className="text-right">{t("outstandingBalance")}</TableHead>
                  {canEdit ? <TableHead className="sm:sticky sm:right-0 bg-card" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">
                      <Link href={`/dashboard/suppliers/${supplier.id}`} className="hover:underline">
                        {supplier.name}
                      </Link>
                    </TableCell>
                    <TableCell>{formatOptionalText(supplier.contact_person)}</TableCell>
                    <TableCell>{formatOptionalText(supplier.phone)}</TableCell>
                    <TableCell>{formatOptionalText(supplier.gst_no)}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold",
                        supplier.payable_balance > 0 ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {formatCurrency(supplier.payable_balance)}
                    </TableCell>
                    {canEdit ? (
                      <TableCell className="sm:sticky sm:right-0 bg-card text-right">
                        <div className="flex justify-end gap-2 items-center">
                          <RecordSupplierPaymentDialog
                            supplierId={supplier.id}
                            currentBalance={supplier.payable_balance}
                            trigger={
                              <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2 sm:px-3">
                                <Banknote className="h-3.5 w-3.5" />
                                <span>{t("recordPayment")}</span>
                              </Button>
                            }
                          />
                          <SupplierRowActions supplier={supplier} />
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                <Truck className="h-10 w-10 text-muted-foreground" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noSuppliersYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
