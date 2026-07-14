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
  ClipboardList,
  ArrowRight,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { SalesTrendChart } from "@/components/sales-trend-chart";

function greetingKey(hour: number) {
  if (hour < 12) return "greetingMorning";
  if (hour < 17) return "greetingAfternoon";
  return "greetingEvening";
}

export default async function DashboardPage() {
  const t = await getTranslations("Dashboard");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const sevenDaysAgo = new Date(startOfToday);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const [
    { count: lowStockCount },
    { count: expiringCount },
    { data: todaySales },
    { data: creditCustomers },
    { data: weekSales },
    { data: lowStockItems },
    { data: expiringItems },
    { data: recentSales },
    { count: medicineCount },
  ] = await Promise.all([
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
    supabase
      .from("sales")
      .select("sale_date, total")
      .eq("status", "completed")
      .gte("sale_date", sevenDaysAgo.toISOString()),
    supabase
      .from("v_low_stock")
      .select("medicine_id, name, unit_label, total_quantity_on_hand")
      .order("total_quantity_on_hand")
      .limit(5),
    supabase
      .from("v_expiring_batches")
      .select("batch_id, medicine_name, days_to_expiry")
      .lte("days_to_expiry", 30)
      .order("days_to_expiry")
      .limit(5),
    supabase
      .from("sales")
      .select("id, sale_number, sale_date, total, payment_mode, customers(name)")
      .order("sale_date", { ascending: false })
      .limit(5)
      .returns<
        {
          id: number;
          sale_number: string;
          sale_date: string;
          total: number;
          payment_mode: string;
          customers: { name: string } | null;
        }[]
      >(),
    supabase.from("medicines").select("*", { count: "exact", head: true }),
  ]);

  const todayTotal = (todaySales ?? []).reduce((sum, s) => sum + Number(s.total), 0);
  const totalCredit = (creditCustomers ?? []).reduce(
    (sum, c) => sum + Number(c.credit_balance),
    0,
  );

  const trend = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sevenDaysAgo);
    d.setDate(d.getDate() + i);
    const dayTotal = (weekSales ?? [])
      .filter((s) => new Date(s.sale_date).toDateString() === d.toDateString())
      .reduce((sum, s) => sum + Number(s.total), 0);
    return {
      date: d.toDateString(),
      label: d.toLocaleDateString(undefined, { weekday: "short" }),
      total: dayTotal,
    };
  });

  const isNewStore = (medicineCount ?? 0) === 0;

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

  const checklist = [
    { key: "checklistSupplier", href: "/dashboard/suppliers" },
    { key: "checklistMedicine", href: "/dashboard/inventory" },
    { key: "checklistPurchase", href: "/dashboard/purchases/new" },
    { key: "checklistSale", href: "/dashboard/billing" },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {t(greetingKey(now.getHours()), { name: profile?.full_name ?? "" })}
        </h1>
        <p className="text-sm text-muted-foreground">{t("welcomeSubtitle")}</p>
      </div>

      {isNewStore ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4" />
              {t("checklistTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <p className="mb-2 text-sm text-muted-foreground">{t("checklistSubtitle")}</p>
            {checklist.map((item, i) => (
              <Link
                key={item.key}
                href={item.href}
                className="flex items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-muted"
              >
                <span className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs font-medium">
                    {i + 1}
                  </span>
                  {t(item.key)}
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {(lowStockCount ?? 0) > 0 || (expiringCount ?? 0) > 0 ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>{t("attentionNeededTitle")}</AlertTitle>
          <AlertDescription>
            {t("attentionNeededDescription", {
              lowStock: lowStockCount ?? 0,
              expiring: expiringCount ?? 0,
            })}{" "}
            <Link
              href="/dashboard/reports"
              className="inline-block -my-1.5 py-1.5 font-medium underline underline-offset-2"
            >
              {t("viewReports")}
            </Link>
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{t("salesTrendTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <SalesTrendChart data={trend} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("recentSalesTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {recentSales && recentSales.length > 0 ? (
              recentSales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{sale.customers?.name ?? t("walkIn")}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(sale.sale_date).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <span className="font-medium">₹{sale.total}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">{t("noSalesYet")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("lowStockListTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {lowStockItems && lowStockItems.length > 0 ? (
              lowStockItems.map((item) => (
                <div key={item.medicine_id} className="flex items-center justify-between text-sm">
                  <span>{item.name}</span>
                  <Badge variant="destructive">
                    {item.total_quantity_on_hand} {item.unit_label}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">{t("noLowStock")}</p>
            )}
            {lowStockItems && lowStockItems.length > 0 ? (
              <Link
                href="/dashboard/purchases/new"
                className="-my-1.5 mt-1 inline-block py-1.5 text-sm font-medium text-primary hover:underline"
              >
                {t("reorderNow")}
              </Link>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("expiringListTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiringItems && expiringItems.length > 0 ? (
              expiringItems.map((item) => (
                <div key={item.batch_id} className="flex items-center justify-between text-sm">
                  <span>{item.medicine_name}</span>
                  <Badge variant={item.days_to_expiry < 0 ? "destructive" : "secondary"}>
                    {item.days_to_expiry < 0
                      ? t("expired")
                      : t("daysLeft", { days: item.days_to_expiry })}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">{t("noExpiring")}</p>
            )}
          </CardContent>
        </Card>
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
