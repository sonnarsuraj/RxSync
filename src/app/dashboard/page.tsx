import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  IndianRupee,
  PackageX,
  CalendarClock,
  Wallet,
  Receipt,
  PackagePlus,
  ShoppingCart,
  TriangleAlert,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const t = await getTranslations("Dashboard");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [{ count: lowStockCount }, { count: expiringCount }, { data: todaySales }, { data: creditCustomers }] =
    await Promise.all([
      supabase.from("v_low_stock").select("*", { count: "exact", head: true }),
      supabase
        .from("v_expiring_batches")
        .select("*", { count: "exact", head: true })
        .lte("days_to_expiry", 30),
      supabase
        .from("sales")
        .select("total")
        .eq("status", "completed")
        .gte("sale_date", startOfToday.toISOString()),
      supabase.from("customers").select("credit_balance").gt("credit_balance", 0),
    ]);

  const todayTotal = (todaySales ?? []).reduce((sum, s) => sum + Number(s.total), 0);
  const totalCredit = (creditCustomers ?? []).reduce(
    (sum, c) => sum + Number(c.credit_balance),
    0,
  );

  const stats = [
    {
      key: "todaySales",
      value: `₹${todayTotal.toFixed(2)}`,
      href: "/dashboard/reports",
      icon: IndianRupee,
      tone: "text-success bg-success/10",
    },
    {
      key: "lowStock",
      value: lowStockCount ?? 0,
      href: "/dashboard/reports",
      icon: PackageX,
      tone: (lowStockCount ?? 0) > 0 ? "text-destructive bg-destructive/10" : "text-muted-foreground bg-muted",
    },
    {
      key: "expiringSoon",
      value: expiringCount ?? 0,
      href: "/dashboard/reports",
      icon: CalendarClock,
      tone: (expiringCount ?? 0) > 0 ? "text-destructive bg-destructive/10" : "text-muted-foreground bg-muted",
    },
    {
      key: "outstandingCredit",
      value: `₹${totalCredit.toFixed(2)}`,
      href: "/dashboard/customers",
      icon: Wallet,
      tone: "text-primary bg-primary/10",
    },
  ] as const;

  const quickActions = [
    { key: "quickActionBilling", href: "/dashboard/billing", icon: Receipt },
    { key: "quickActionInventory", href: "/dashboard/inventory", icon: PackagePlus },
    { key: "quickActionPurchase", href: "/dashboard/purchases/new", icon: ShoppingCart },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {t("welcomeTitle", { name: profile?.full_name ?? "" })}
        </h1>
        <p className="text-sm text-muted-foreground">{t("welcomeSubtitle")}</p>
      </div>

      {(lowStockCount ?? 0) > 0 || (expiringCount ?? 0) > 0 ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>{t("attentionNeededTitle")}</AlertTitle>
          <AlertDescription>
            {t("attentionNeededDescription", {
              lowStock: lowStockCount ?? 0,
              expiring: expiringCount ?? 0,
            })}{" "}
            <Link href="/dashboard/reports">{t("viewReports")}</Link>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.key} href={stat.href}>
              <Card className="transition-colors hover:bg-muted/50">
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                  <CardTitle className="text-sm font-normal text-muted-foreground">
                    {t(stat.key)}
                  </CardTitle>
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full ${stat.tone}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-semibold">{stat.value}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("quickActionsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Button
                key={action.key}
                variant="outline"
                render={<Link href={action.href} />}
                nativeButton={false}
              >
                <Icon className="h-4 w-4" />
                {t(action.key)}
              </Button>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
