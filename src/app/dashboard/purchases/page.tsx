import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShoppingCart, IndianRupee, CalendarClock } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
  const totalSpend = purchases?.reduce((sum, p) => sum + p.total, 0) ?? 0;
  const thisMonthSpend =
    purchases
      ?.filter((p) => {
        const d = new Date(p.purchase_date);
        const now = new Date();
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      })
      .reduce((sum, p) => sum + p.total, 0) ?? 0;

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
              <Button render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
                {t("newPurchase")}
              </Button>
            </div>
          ) : null}
        </div>
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("title")}
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{totalPurchases}</div>
          </CardContent>
        </Card>
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("total")}
            </CardTitle>
            <IndianRupee className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">₹{totalSpend.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("thisMonth")}
            </CardTitle>
            <CalendarClock className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">₹{thisMonthSpend.toFixed(2)}</div>
          </CardContent>
        </Card>
      </div>

      <div className="overflow-hidden rounded-2xl border border-primary/5 bg-card text-card-foreground shadow-sm">
        <div className="flex items-center border-b bg-muted/30 px-6 py-5">
          <ShoppingCart className="mr-3 h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{t("title")}</h2>
        </div>

        {purchases && purchases.length > 0 ? (
          <Table>
            <TableHeader className="bg-muted/10">
              <TableRow className="hover:bg-transparent">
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
          <div className="flex flex-col items-center justify-center gap-4 bg-muted/10 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-primary/10 bg-primary/10 shadow-inner">
              <ShoppingCart className="h-10 w-10 text-primary/80" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">{t("noPurchasesYet")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
