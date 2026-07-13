import Link from "next/link";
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

export default async function PurchasesPage() {
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  const { data: purchases } = await supabase
    .from("purchases")
    .select("id, purchase_date, invoice_number, total, suppliers(name)")
    .order("purchase_date", { ascending: false })
    .returns<
      {
        id: number;
        purchase_date: string;
        invoice_number: string | null;
        total: number;
        suppliers: { name: string } | null;
      }[]
    >();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canEdit ? (
          <Button render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
            {t("newPurchase")}
          </Button>
        ) : null}
      </div>

      {purchases && purchases.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("date")}</TableHead>
              <TableHead>{t("supplier")}</TableHead>
              <TableHead>{t("invoiceNumber")}</TableHead>
              <TableHead>{t("total")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchases.map((purchase) => (
              <TableRow key={purchase.id}>
                <TableCell>
                  {new Date(purchase.purchase_date).toLocaleDateString()}
                </TableCell>
                <TableCell>{purchase.suppliers?.name}</TableCell>
                <TableCell>{purchase.invoice_number}</TableCell>
                <TableCell>₹{purchase.total}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noPurchasesYet")}</p>
      )}
    </div>
  );
}
