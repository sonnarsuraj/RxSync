import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  IndianRupee,
  PackagePlus,
  PackageX,
  Receipt,
  ShoppingCart,
  Sparkles,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { SalesTrendChart } from "@/components/sales-trend-chart";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime } from "@/lib/utils";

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

  const todayTotal = (todaySales ?? []).reduce((sum, sale) => sum + Number(sale.total), 0);
  const totalCredit = (creditCustomers ?? []).reduce(
    (sum, customer) => sum + Number(customer.credit_balance),
    0,
  );

  const trend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(sevenDaysAgo);
    date.setDate(date.getDate() + index);
    const total = (weekSales ?? [])
      .filter((sale) => new Date(sale.sale_date).toDateString() === date.toDateString())
      .reduce((sum, sale) => sum + Number(sale.total), 0);

    return {
      date: date.toDateString(),
      label: date.toLocaleDateString(undefined, { weekday: "short" }),
      total,
    };
  });

  const isNewStore = (medicineCount ?? 0) === 0;

  const stats = [
    {
      key: "todaySales",
      value: formatCurrency(todayTotal),
      href: "/dashboard/reports",
      icon: <IndianRupee className="h-4 w-4" />,
      tone: "text-success",
      hint: t("hintTodaySales"),
    },
    {
      key: "lowStock",
      value: lowStockCount ?? 0,
      href: "/dashboard/reports",
      icon: <PackageX className="h-4 w-4" />,
      tone: (lowStockCount ?? 0) > 0 ? "text-destructive" : "text-muted-foreground",
      hint: t("hintLowStock"),
    },
    {
      key: "expiringSoon",
      value: expiringCount ?? 0,
      href: "/dashboard/reports",
      icon: <CalendarClock className="h-4 w-4" />,
      tone: (expiringCount ?? 0) > 0 ? "text-destructive" : "text-muted-foreground",
      hint: t("hintExpiringSoon"),
    },
    {
      key: "outstandingCredit",
      value: formatCurrency(totalCredit),
      href: "/dashboard/customers",
      icon: <Wallet className="h-4 w-4" />,
      tone: "text-primary",
      hint: t("hintOutstandingCredit"),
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
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t(greetingKey(now.getHours()), { name: profile?.full_name ?? "" })}
        description={t("welcomeSubtitle")}
        icon={<Sparkles className="h-5 w-5" />}
      />

      {/* Top Level KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.key} href={stat.href}>
            <MetricCard
              label={t(stat.key)}
              value={stat.value}
              hint={stat.hint}
              icon={stat.icon}
              iconTone={stat.tone}
              className="transition-transform hover:-translate-y-0.5 h-full"
            />
          </Link>
        ))}
      </div>

      {(lowStockCount ?? 0) > 0 || (expiringCount ?? 0) > 0 ? (
        <Alert variant="destructive" className="shadow-sm border-destructive/20 bg-destructive/5">
          <TriangleAlert className="h-4 w-4" />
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

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 items-start">
        {/* Left Column (Main Content) */}
        <div className="flex flex-col gap-6 xl:col-span-2">
          {/* Quick Actions */}
          <Card className="shadow-sm border overflow-hidden">
            <CardHeader className="bg-muted/30 pb-4 border-b">
              <CardTitle className="text-base">{t("quickActionsTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x p-0">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Button
                    key={action.key}
                    variant="ghost"
                    render={<Link href={action.href} />}
                    nativeButton={false}
                    className="h-auto w-full justify-start sm:justify-center rounded-none px-6 py-6 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex flex-col items-center gap-3">
                      <div className="rounded-full bg-primary/10 p-3 text-primary">
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="font-medium">{t(action.key)}</span>
                    </div>
                  </Button>
                );
              })}
            </CardContent>
          </Card>

          {/* Sales Trend */}
          <Card className="shadow-sm border">
            <CardHeader>
              <CardTitle className="text-base">{t("salesTrendTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <SalesTrendChart data={trend} />
            </CardContent>
          </Card>

          {/* Recent Sales */}
          <Card className="shadow-sm border">
            <CardHeader>
              <CardTitle className="text-base">{t("recentSalesTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {recentSales && recentSales.length > 0 ? (
                recentSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-sm shadow-sm transition-colors hover:bg-muted/50"
                  >
                    <div>
                      <p className="font-medium">{sale.customers?.name ?? t("walkIn")}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(sale.sale_date)}
                      </p>
                    </div>
                    <span className="font-medium text-foreground">{formatCurrency(sale.total)}</span>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
                  <p className="text-sm">{t("noSalesYet")}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column (Side Content) */}
        <div className="flex flex-col gap-6">
          {isNewStore ? (
            <Card className="shadow-sm border border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-primary">
                  <ClipboardList className="h-5 w-5" />
                  {t("checklistTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p className="mb-2 text-sm text-primary/80">{t("checklistSubtitle")}</p>
                {checklist.map((item, index) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    className="flex items-center justify-between rounded-lg border bg-background px-4 py-3 text-sm transition-colors hover:bg-muted/50 shadow-sm"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-xs font-medium text-primary">
                        {index + 1}
                      </span>
                      {t(item.key)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card className="shadow-sm border">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <PackageX className="h-4 w-4 text-destructive" />
                {t("lowStockListTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {lowStockItems && lowStockItems.length > 0 ? (
                lowStockItems.map((item) => (
                  <div
                    key={item.medicine_id}
                    className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-sm shadow-sm"
                  >
                    <span className="font-medium truncate mr-2">{item.name}</span>
                    <Badge variant="destructive" className="shrink-0">
                      {item.total_quantity_on_hand} {item.unit_label}
                    </Badge>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{t("noLowStock")}</p>
              )}
              {lowStockItems && lowStockItems.length > 0 ? (
                <Button variant="outline" className="w-full mt-2" render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
                  {t("reorderNow")}
                </Button>
              ) : null}
            </CardContent>
          </Card>

          <Card className="shadow-sm border">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-destructive" />
                {t("expiringListTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {expiringItems && expiringItems.length > 0 ? (
                expiringItems.map((item) => (
                  <div
                    key={item.batch_id}
                    className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3 text-sm shadow-sm"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-medium truncate mr-2">{item.medicine_name}</span>
                      <Badge variant={item.days_to_expiry < 0 ? "destructive" : "secondary"} className="shrink-0">
                        {item.days_to_expiry < 0
                          ? t("expired")
                          : t("daysLeft", { days: item.days_to_expiry })}
                      </Badge>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{t("noExpiring")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
