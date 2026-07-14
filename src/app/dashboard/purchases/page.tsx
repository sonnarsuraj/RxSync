import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarClock, IndianRupee, ShoppingCart } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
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
import { formatCurrency, formatDate, formatOptionalText } from "@/lib/utils";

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
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<ShoppingCart className="h-5 w-5" />}
        action={
          canEdit ? (
            <Button render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
              {t("newPurchase")}
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalPurchases}
          hint={t("metricPurchasesHint")}
          icon={<ShoppingCart className="h-4 w-4" />}
        />
        <MetricCard
          label={t("total")}
          value={formatCurrency(totalSpend)}
          hint={t("metricTotalSpendHint")}
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <MetricCard
          label={t("thisMonth")}
          value={formatCurrency(thisMonthSpend)}
          hint={t("metricMonthSpendHint")}
          icon={<CalendarClock className="h-4 w-4" />}
          iconTone="text-amber-500"
        />
      </div>

      <Card className="section-panel border-0">
        <CardHeader className="soft-divider flex flex-row items-center justify-between pb-4">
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchases.map((purchase) => (
                  <TableRow key={purchase.id}>
                    <TableCell>{formatDate(purchase.purchase_date)}</TableCell>
                    <TableCell>{formatOptionalText(purchase.suppliers?.name)}</TableCell>
                    <TableCell>{formatOptionalText(purchase.invoice_number)}</TableCell>
                    <TableCell>{formatCurrency(purchase.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/70 bg-white/75 shadow-inner">
                <ShoppingCart className="h-10 w-10 text-primary/80" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noPurchasesYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
