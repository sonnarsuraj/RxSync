import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShoppingCart } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { PurchaseRowActions } from "./purchase-row-actions";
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
import { formatCurrency, formatDate, formatOptionalText } from "@/lib/utils";

export default async function PurchasesPage() {
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  let query = supabase
    .from("purchases")
    .select("id, purchase_date, invoice_number, total, supplier_id, suppliers(name)")
    .order("purchase_date", { ascending: false });

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  const { data: purchases } = await query.returns<
    {
      id: number;
      purchase_date: string;
      invoice_number: string | null;
      total: number;
      supplier_id: string | null;
      suppliers: { name: string } | null;
    }[]
  >();

  const totalPurchases = purchases?.length ?? 0;
  const totalSpend = purchases?.reduce((sum, purchase) => sum + purchase.total, 0) ?? 0;
  const thisMonthSpend =
    purchases
      ?.filter((purchase) => {
        const date = new Date(purchase.purchase_date);
        const now = new Date();
        return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
      })
      .reduce((sum, purchase) => sum + purchase.total, 0) ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          canEdit ? (
            <Button render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
              {t("newPurchase")}
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalPurchases}
          hint={t("metricPurchasesHint")}
        />
        <MetricCard
          label={t("total")}
          value={formatCurrency(totalSpend)}
          hint={t("metricTotalSpendHint")}
        />
        <MetricCard
          label={t("thisMonth")}
          value={formatCurrency(thisMonthSpend)}
          hint={t("metricMonthSpendHint")}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="text-base">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {purchases && purchases.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("supplier")}</TableHead>
                  <TableHead>{t("invoiceNumber")}</TableHead>
                  <TableHead>{t("total")}</TableHead>
                  {canEdit ? <TableHead className="sm:sticky sm:right-0 bg-card" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchases.map((purchase) => (
                  <TableRow key={purchase.id}>
                    <TableCell>{formatDate(purchase.purchase_date)}</TableCell>
                    <TableCell>
                      {purchase.supplier_id && purchase.suppliers?.name ? (
                        <Link
                          href={`/dashboard/suppliers/${purchase.supplier_id}`}
                          className="text-primary hover:underline"
                        >
                          {purchase.suppliers.name}
                        </Link>
                      ) : (
                        formatOptionalText(purchase.suppliers?.name)
                      )}
                    </TableCell>
                    <TableCell>
                      <Link href={`/dashboard/purchases/${purchase.id}/edit`} className="hover:underline">
                        {formatOptionalText(purchase.invoice_number)}
                      </Link>
                    </TableCell>
                    <TableCell>{formatCurrency(purchase.total)}</TableCell>
                    {canEdit ? (
                      <TableCell className="sm:sticky sm:right-0 bg-card">
                        <PurchaseRowActions
                          purchaseId={purchase.id}
                          supplierId={purchase.supplier_id ? Number(purchase.supplier_id) : null}
                          invoiceNumber={purchase.invoice_number}
                          purchaseDate={purchase.purchase_date}
                        />
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                <ShoppingCart className="h-10 w-10 text-muted-foreground" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noPurchasesYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
