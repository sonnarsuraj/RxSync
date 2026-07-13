import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    { key: "todaySales", value: `₹${todayTotal.toFixed(2)}`, href: "/dashboard/reports" },
    { key: "lowStock", value: lowStockCount ?? 0, href: "/dashboard/reports" },
    { key: "expiringSoon", value: expiringCount ?? 0, href: "/dashboard/reports" },
    { key: "outstandingCredit", value: `₹${totalCredit.toFixed(2)}`, href: "/dashboard/customers" },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {t("welcomeTitle", { name: profile?.full_name ?? "" })}
        </h1>
        <p className="text-sm text-muted-foreground">{t("welcomeSubtitle")}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.key} href={stat.href}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="text-sm font-normal text-muted-foreground">
                  {t(stat.key)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{stat.value}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("quickActionsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Link href="/dashboard/billing" className="text-sm font-medium hover:underline">
            {t("quickActionBilling")}
          </Link>
          <Link href="/dashboard/inventory" className="text-sm font-medium hover:underline">
            {t("quickActionInventory")}
          </Link>
          <Link href="/dashboard/purchases/new" className="text-sm font-medium hover:underline">
            {t("quickActionPurchase")}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
