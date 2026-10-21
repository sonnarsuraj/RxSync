import Link from "next/link";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/metric-card";
import { SalesTrendChart } from "@/components/sales-trend-chart";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { ImportMedicinesDialog } from "@/app/dashboard/inventory/import-medicines-dialog";
import { getCurrentProfile, canEditInventory, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { getStartOfTodayIST, getISTHour } from "@/lib/date-utils";
import { cookies } from "next/headers";
import { dismissOnboarding } from "@/lib/actions/ui";

function greetingKey(hour: number) {
  if (hour < 12) return "greetingMorning";
  if (hour < 17) return "greetingAfternoon";
  return "greetingEvening";
}

export default async function DashboardPage() {
  const t = await getTranslations("Dashboard");
  const tInv = await getTranslations("Inventory");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const now = new Date();
  const startOfToday = getStartOfTodayIST(now);
  const thirtyDaysAgo = new Date(startOfToday);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);

  const storeId = profile?.store_id;

  let lowStockQuery = supabase.from("v_low_stock").select("*", { count: "exact", head: true });
  let expiringCountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).lte("days_to_expiry", 30);
  let todaySalesQuery = supabase.from("sales").select("total").eq("status", "completed").gte("sale_date", startOfToday.toISOString());
  // Total udhaar is a sum over every customer with a balance, so read them all (PostgREST caps a request at 1000 rows).
  const creditCustomersQuery = fetchAllRows((from, to) => {
    let q = supabase.from("customers").select("credit_balance").gt("credit_balance", 0).order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });
  let monthSalesQuery = supabase.from("sales").select("sale_date, total").eq("status", "completed").gte("sale_date", thirtyDaysAgo.toISOString());
  let lowStockItemsQuery = supabase.from("v_low_stock").select("medicine_id, name, unit_label, total_quantity_on_hand, reorder_level").order("total_quantity_on_hand").limit(5);
  let expiringItemsQuery = supabase.from("v_expiring_batches").select("batch_id, medicine_name, days_to_expiry").lte("days_to_expiry", 30).order("days_to_expiry").limit(5);
  let recentSalesQuery = supabase.from("sales").select("id, sale_number, sale_date, total, payment_mode, customer_id, customers(name)").order("sale_date", { ascending: false }).limit(5);
  let medicineCountQuery = supabase.from("medicines").select("*", { count: "exact", head: true });
  // select("id"), never "*": medicine_batches has column-level grants (RX-006,
  // purchase_price hidden), so "*" is refused outright and the count came back
  // null — the "opening stock" checklist step could never tick.
  let stockBatchCountQuery = supabase.from("medicine_batches").select("id", { count: "exact", head: true }).gt("quantity_on_hand", 0);
  let purchaseCountQuery = supabase.from("purchases").select("*", { count: "exact", head: true });
  let totalSalesCountQuery = supabase.from("sales").select("*", { count: "exact", head: true });
  let customerCountQuery = supabase.from("customers").select("*", { count: "exact", head: true });

  if (storeId) {
    lowStockQuery = lowStockQuery.eq("store_id", storeId);
    expiringCountQuery = expiringCountQuery.eq("store_id", storeId);
    todaySalesQuery = todaySalesQuery.eq("store_id", storeId);
    monthSalesQuery = monthSalesQuery.eq("store_id", storeId);
    lowStockItemsQuery = lowStockItemsQuery.eq("store_id", storeId);
    expiringItemsQuery = expiringItemsQuery.eq("store_id", storeId);
    recentSalesQuery = recentSalesQuery.eq("store_id", storeId);
    medicineCountQuery = medicineCountQuery.eq("store_id", storeId);
    stockBatchCountQuery = stockBatchCountQuery.eq("store_id", storeId);
    purchaseCountQuery = purchaseCountQuery.eq("store_id", storeId);
    totalSalesCountQuery = totalSalesCountQuery.eq("store_id", storeId);
    customerCountQuery = customerCountQuery.eq("store_id", storeId);
  }

  const [
    { count: lowStockCount },
    { count: expiringCount },
    { data: todaySales },
    { data: creditCustomers },
    { data: monthSales },
    { data: lowStockItems },
    { data: expiringItems },
    { data: recentSales },
    { count: medicineCount },
    { count: stockBatchCount },
    { count: purchaseCount },
    { count: totalSalesCount },
    { count: customerCount },
  ] = await Promise.all([
    lowStockQuery,
    expiringCountQuery,
    todaySalesQuery,
    creditCustomersQuery,
    monthSalesQuery,
    lowStockItemsQuery,
    expiringItemsQuery,
    recentSalesQuery.returns<
      {
        id: number;
        sale_number: string;
        sale_date: string;
        total: number;
        payment_mode: string;
        customer_id: number | null;
        customers: { name: string } | null;
      }[]
    >(),
    medicineCountQuery,
    stockBatchCountQuery,
    purchaseCountQuery,
    totalSalesCountQuery,
    customerCountQuery,
  ]);

  const todayTotal = (todaySales ?? []).reduce((sum, sale) => sum + Number(sale.total), 0);
  const totalCredit = (creditCustomers ?? []).reduce(
    (sum, customer) => sum + Number(customer.credit_balance),
    0,
  );

  // Bucket by *IST* calendar date. The buckets start at IST midnight, which
  // is 18:30 UTC of the previous day, so keying them with toISOString() put
  // every bucket one day behind its sales — today's sales never showed up
  // and the chart read ₹0 while "Today's sales" didn't.
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istDateKey = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  const totalByDay = new Map<string, number>();
  for (const sale of monthSales ?? []) {
    const key = istDateKey(new Date(sale.sale_date));
    totalByDay.set(key, (totalByDay.get(key) ?? 0) + Number(sale.total));
  }
  const trend = Array.from({ length: 30 }, (_, index) => {
    const dayStart = new Date(thirtyDaysAgo.getTime() + index * 24 * 60 * 60 * 1000);
    const dateISO = istDateKey(dayStart);
    return {
      date: dateISO,
      label: new Date(`${dateISO}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      total: totalByDay.get(dateISO) ?? 0,
    };
  });

  const hasMedicine = (medicineCount ?? 0) > 0;
  const hasPurchase = (purchaseCount ?? 0) > 0;
  // Stock can arrive without a purchase (Excel import with opening stock),
  // and a store that sold out of a recorded purchase still has stocked up —
  // either one completes the "opening stock" step, so an import-first store
  // isn't nagged to record a purchase (or add a supplier) it doesn't need.
  const hasStock = (stockBatchCount ?? 0) > 0 || hasPurchase;
  const hasSale = (totalSalesCount ?? 0) > 0;

  const cookieStore = await cookies();
  const skipOnboarding = cookieStore.get("rxsync_skip_onboarding")?.value === "1";
  const isNewStore = (!hasMedicine || !hasStock || !hasSale) && !skipOnboarding;
  const needsAttention = (lowStockCount ?? 0) + (expiringCount ?? 0) > 0;

  // Same gate the Inventory/Purchases pages use for their add/import buttons —
  // staff and accountant accounts still see the checklist but get a plain link.
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const startLink = (href: string) => (
    <Button size="sm" render={<Link href={href} />} nativeButton={false} className="w-full justify-between">
      {t("checklistStart")} <ArrowRight className="h-3 w-3 ml-2" />
    </Button>
  );

  const steps = [
    {
      key: "checklistMedicine",
      descKey: "checklistMedicineDesc",
      done: hasMedicine,
      actions: canEdit ? (
        <div className="flex flex-col gap-2">
          <MedicineFormDialog trigger={<Button size="sm" className="w-full">{t("quickActionInventory")}</Button>} />
          <ImportMedicinesDialog trigger={<Button size="sm" variant="outline" className="w-full">{tInv("importMedicines")}</Button>} />
        </div>
      ) : (
        startLink("/dashboard/inventory")
      ),
    },
    {
      key: "checklistPurchase",
      descKey: "checklistPurchaseDesc",
      done: hasStock,
      actions: canEdit ? (
        <div className="flex flex-col gap-2">
          <Button size="sm" render={<Link href="/dashboard/purchases/new" />} nativeButton={false} className="w-full">
            {t("quickActionPurchase")}
          </Button>
          <Button size="sm" variant="outline" render={<Link href="/dashboard/suppliers" />} nativeButton={false} className="w-full">
            {t("checklistAddSupplier")}
          </Button>
        </div>
      ) : (
        startLink("/dashboard/purchases")
      ),
    },
    {
      key: "checklistSale",
      descKey: "checklistSaleDesc",
      done: hasSale,
      actions: startLink("/dashboard/billing"),
    },
  ];

  const activeStepIndex = steps.findIndex(s => !s.done);
  // Optional tip (not a step, so it never blocks the checklist): a store that already runs an udhaar notebook can bring
  // its customers and balances over in one go. Shown only while it has no customers yet.
  const showCustomerImportTip = (customerCount ?? 0) === 0 && !!profile && canSetOpeningBalance(profile.role);

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{t(greetingKey(getISTHour(now)))}</p>
          <h1 className="font-heading text-2xl font-bold">{profile?.full_name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            render={<Link href="/dashboard/billing" />}
            nativeButton={false}
            title="Open POS Counter to bill medicines, calculate GST, and issue invoices to walk-in or credit customers."
          >
            + {t("quickActionBilling")}
          </Button>
          <MedicineFormDialog
            trigger={
              <Button
                variant="outline"
                title="Open dialog to create a new medicine entry with HSN code, GST rate, and reorder levels."
              >
                {t("quickActionInventory")}
              </Button>
            }
          />
          <Button
            variant="outline"
            render={<Link href="/dashboard/purchases/new" />}
            nativeButton={false}
            title="Log a new inward stock purchase invoice from a distributor/supplier."
          >
            {t("quickActionPurchase")}
          </Button>
        </div>
      </div>

      {needsAttention ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-warning/30 bg-warning/15 px-4 py-3 text-sm">
          <div className="flex flex-1 items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-warning" />
            <span className="text-warning">
              <strong className="font-semibold">{t("attentionNeededTitle")}</strong>{" "}
              <span className="text-warning/90">
                {t("attentionNeededDescription", {
                  lowStock: lowStockCount ?? 0,
                  expiring: expiringCount ?? 0,
                })}
              </span>
            </span>
          </div>
          
          <div className="flex items-center gap-4 shrink-0 ml-4 sm:ml-0">
            {(lowStockCount ?? 0) > 0 && (
              <Link href="/dashboard/reports?tab=lowStock" className="text-xs font-bold text-warning hover:underline flex items-center gap-1">
                {t("viewLowStock")} &rarr;
              </Link>
            )}
            {(expiringCount ?? 0) > 0 && (
              <Link href="/dashboard/reports?tab=expiring" className="text-xs font-bold text-warning hover:underline flex items-center gap-1">
                {t("viewExpiring")} &rarr;
              </Link>
            )}
          </div>
        </div>
      ) : null}

      {isNewStore ? (
        <Card className="border-primary/20 bg-primary/5 relative">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base text-primary font-bold tracking-tight">{t("checklistWelcome")}</CardTitle>
            <form action={dismissOnboarding}>
              <Button type="submit" variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground hover:text-foreground">
                {t("checklistSkip")}
              </Button>
            </form>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
              {steps.map((item, index) => {
                const isActive = index === activeStepIndex;
                const isPast = index < activeStepIndex;
                
                return (
                  <div key={item.key} className={`flex flex-col gap-2 flex-1 ${!isPast && !isActive ? 'opacity-50 grayscale' : ''}`}>
                    <div className="flex items-center gap-2">
                      {isPast ? (
                        <CheckCircle2 className="h-5 w-5 text-success" />
                      ) : isActive ? (
                        <Circle className="h-5 w-5 text-primary fill-primary/20" />
                      ) : (
                        <Circle className="h-5 w-5 text-muted-foreground" />
                      )}
                      <span className={`text-sm font-semibold ${isPast ? 'text-muted-foreground line-through' : isActive ? 'text-foreground' : 'text-muted-foreground'}`}>
                        {t(item.key)}
                      </span>
                    </div>
                    {isActive && (
                      <div className="pl-7 pr-2">
                        <p className="text-xs text-muted-foreground mb-3">{t(item.descKey)}</p>
                        {item.actions}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {showCustomerImportTip ? (
              <div className="mt-4 flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">{t("checklistCustomersTip")}</p>
                <Button size="sm" variant="outline" render={<Link href="/dashboard/customers/import" />} nativeButton={false}>
                  {t("checklistImportCustomers")}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link href="/dashboard/daily-collection" className="block transition-colors">
          <MetricCard label={t("todaySales")} value={formatCurrency(todayTotal)} hint={t("hintTodaySales")} className="hover:border-primary/40" />
        </Link>
        <Link href="/dashboard/reports?tab=lowStock" className="block transition-colors">
          <MetricCard
            label={t("lowStock")}
            value={lowStockCount ?? 0}
            hint={t("hintLowStock")}
            tone={(lowStockCount ?? 0) > 0 ? "warning" : "default"}
            className="hover:border-primary/40"
          />
        </Link>
        <Link href="/dashboard/reports?tab=expiring" className="block transition-colors">
          <MetricCard
            label={t("expiringSoon")}
            value={expiringCount ?? 0}
            hint={t("hintExpiringSoon")}
            tone={(expiringCount ?? 0) > 0 ? "warning" : "default"}
            className="hover:border-primary/40"
          />
        </Link>
        <Link href="/dashboard/outstanding" className="block transition-colors">
          <MetricCard
            label={t("outstandingCredit")}
            value={formatCurrency(totalCredit)}
            hint={t("hintOutstandingCredit")}
            className="hover:border-primary/40"
          />
        </Link>
      </div>

      {/* Row 1: Sales Chart & Recent Sales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 shadow-sm border border-border/80">
          <SalesTrendChart data={trend} hideCustomDate={true} defaultPreset="month" />
        </Card>

        <Card className="gap-0 py-1.5 shadow-sm border border-border/80">
          <div className="flex items-center justify-between px-5 pt-3 pb-2.5 border-b border-border/60">
            <h3 className="text-sm font-bold text-foreground">{t("recentSalesTitle")}</h3>
            <Link href="/dashboard/reports" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 transition-colors">
              {t("viewAllSales")} &rarr;
            </Link>
          </div>
          <CardContent className="flex flex-col px-5 pt-2">
            {recentSales && recentSales.length > 0 ? (
              recentSales.map((sale) => (
                <div
                  key={sale.id}
                  className="flex items-center justify-between border-t border-dashed border-border/60 py-2.5 text-sm first:border-t-0"
                >
                  <div>
                    <p className="font-semibold text-foreground">
                      {sale.customer_id ? (
                        <Link href={`/dashboard/customers/${sale.customer_id}`} className="hover:underline hover:text-primary">
                          {sale.customers?.name ?? t("walkIn")}
                        </Link>
                      ) : (
                        sale.customers?.name ?? t("walkIn")
                      )}
                    </p>
                    <p className="text-[0.6875rem] text-muted-foreground">
                      {formatDateTime(sale.sale_date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Link href={`/dashboard/sales/${sale.id}/invoice`} target="_blank" className="font-bold hover:underline">
                      {formatCurrency(sale.total)}
                    </Link>
                    <Link
                      href={`/dashboard/sales/${sale.id}/invoice`}
                      target="_blank"
                      className="text-muted-foreground hover:text-primary transition-colors"
                      title="Print Invoice"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>
                    </Link>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("noSalesYet")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Low Stock List & Expiring Soon List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="gap-0 py-1.5 shadow-sm border border-border/80">
          <div className="flex items-center justify-between px-5 pt-3 pb-2.5 border-b border-border/60">
            <h3 className="text-sm font-bold text-foreground">{t("lowStockListTitle")}</h3>
            <span className="text-xs text-muted-foreground font-medium">{t("lowStockColumnHint")}</span>
          </div>
          <CardContent className="flex flex-col px-5 pt-2">
            {lowStockItems && lowStockItems.length > 0 ? (
              lowStockItems.map((item) => (
                <div
                  key={item.medicine_id}
                  className="flex items-center justify-between gap-2.5 border-t border-dashed border-border/60 py-2.5 first:border-t-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                    <p className="text-[0.6875rem] text-muted-foreground">
                      {t("lowStockLine", {
                        qty: item.total_quantity_on_hand,
                        unit: item.unit_label,
                        reorder: item.reorder_level,
                      })}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0 text-primary font-semibold"
                    render={<Link href={`/dashboard/purchases/new?medicineId=${item.medicine_id}`} />}
                    nativeButton={false}
                  >
                    {t("reorderNow")}
                  </Button>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("noLowStock")}</p>
            )}
          </CardContent>
        </Card>

        <Card className="gap-0 py-1.5 shadow-sm border border-border/80">
          <div className="flex items-center justify-between px-5 pt-3 pb-2.5 border-b border-border/60">
            <h3 className="text-sm font-bold text-foreground">{t("expiringListTitle")}</h3>
            <span className="text-xs text-muted-foreground font-medium">{t("expiringColumnHint")}</span>
          </div>
          <CardContent className="flex flex-col px-5 pt-2">
            {expiringItems && expiringItems.length > 0 ? (
              expiringItems.map((item) => (
                <div
                  key={item.batch_id}
                  className="flex items-center justify-between gap-2.5 border-t border-dashed border-border/60 py-2.5 first:border-t-0"
                >
                  <span className="truncate text-sm font-semibold text-foreground min-w-0">{item.medicine_name}</span>
                  <Badge variant={item.days_to_expiry < 0 ? "destructive" : "warning"} className="shrink-0 font-semibold">
                    {item.days_to_expiry < 0
                      ? t("expired")
                      : t("daysLeft", { days: item.days_to_expiry })}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("noExpiring")}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
