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
    <div className="flex flex-col gap-6">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t(greetingKey(now.getHours()), { name: profile?.full_name ?? "" })}
        description={t("welcomeSubtitle")}
        icon={<Sparkles className="h-5 w-5" />}
      />

      {isNewStore ? (
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4" />
              {t("checklistTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <p className="mb-2 text-sm text-muted-foreground">{t("checklistSubtitle")}</p>
            {checklist.map((item, index) => (
              <Link
                key={item.key}
                href={item.href}
                className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/60 px-3 py-3 text-sm transition-colors hover:bg-white"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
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

      {(lowStockCount ?? 0) > 0 || (expiringCount ?? 0) > 0 ? (
        <Alert variant="destructive" className="section-panel border-destructive/20 bg-white/80">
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.key} href={stat.href}>
            <MetricCard
              label={t(stat.key)}
              value={stat.value}
              hint={stat.hint}
              icon={stat.icon}
              iconTone={stat.tone}
              className="transition-transform hover:-translate-y-0.5"
            />
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.8fr_1fr]">
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="text-base">{t("salesTrendTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <SalesTrendChart data={trend} />
          </CardContent>
        </Card>

        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="text-base">{t("recentSalesTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {recentSales && recentSales.length > 0 ? (
              recentSales.map((sale) => (
                <div
                  key={sale.id}
                  className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/60 px-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{sale.customers?.name ?? t("walkIn")}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(sale.sale_date)}
                    </p>
                  </div>
                  <span className="font-medium">{formatCurrency(sale.total)}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">{t("noSalesYet")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="text-base">{t("lowStockListTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {lowStockItems && lowStockItems.length > 0 ? (
              lowStockItems.map((item) => (
                <div
                  key={item.medicine_id}
                  className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/60 px-3 py-3 text-sm"
                >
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

        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="text-base">{t("expiringListTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiringItems && expiringItems.length > 0 ? (
              expiringItems.map((item) => (
                <div
                  key={item.batch_id}
                  className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/60 px-3 py-3 text-sm"
                >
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

      <Card className="section-panel border-0">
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
                className="min-w-44 justify-start rounded-2xl bg-white/70 px-4 py-6 hover:bg-white"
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
