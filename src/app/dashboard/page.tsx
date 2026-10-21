import { Suspense } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { ImportMedicinesDialog } from "@/app/dashboard/inventory/import-medicines-dialog";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DashboardActionHub } from "@/components/dashboard/dashboard-action-hub";
import { DashboardCounterCard } from "@/components/dashboard/dashboard-counter-card";
import { DashboardKpiDeck } from "@/components/dashboard/dashboard-kpi-deck";
import { DashboardTrendCard, type TrendPoint } from "@/components/dashboard/dashboard-trend-card";
import { DashboardActivityStream, type ActivityRow } from "@/components/dashboard/dashboard-activity-stream";
import { DashboardRefillStrip } from "@/components/dashboard/dashboard-refill-strip";
import { DashboardMarginChip } from "@/components/dashboard/dashboard-margin-chip";
import { getCurrentProfile, canEditInventory, canSetOpeningBalance, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatDateTime } from "@/lib/utils";
import { getStartOfTodayIST, getISTHour } from "@/lib/date-utils";
import { percentChange, summarizeCounter, type CounterSale } from "@/lib/dashboard-counter";
import { cookies } from "next/headers";
import { dismissOnboarding } from "@/lib/actions/ui";

function greetingKey(hour: number) {
  if (hour < 12) return "greetingMorning";
  if (hour < 17) return "greetingAfternoon";
  return "greetingEvening";
}

type RecentSale = {
  id: number;
  sale_number: string;
  sale_date: string;
  total: number;
  amount_paid: number;
  payment_mode: "cash" | "card" | "upi" | "credit";
  customer_id: number | null;
  customers: { name: string; phone: string | null; credit_balance: number } | null;
  sale_items: { quantity: number; medicines: { name: string; prescription_required: boolean } | null }[];
};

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
  const todayISO = startOfToday.toISOString();

  let lowStockQuery = supabase.from("v_low_stock").select("*", { count: "exact", head: true });
  let expiringCountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).lte("days_to_expiry", 30);
  let expiring60CountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).lte("days_to_expiry", 60);
  // A busy day can pass PostgREST's 1000-row cap, so the day's bills and the 30-day chart are read in pages
  // (an `id` tiebreaker keeps the pages stable).
  const todaySalesQuery = fetchAllRows((from, to) => {
    let q = supabase.from("sales").select("total, amount_paid, payment_mode, cash_portion").eq("status", "completed").gte("sale_date", todayISO).order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });
  // Total udhaar is a sum over every customer with a balance, so read them all.
  const creditCustomersQuery = fetchAllRows((from, to) => {
    let q = supabase.from("customers").select("credit_balance").gt("credit_balance", 0).order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });
  const monthSalesQuery = fetchAllRows((from, to) => {
    let q = supabase.from("sales").select("sale_date, total").eq("status", "completed").gte("sale_date", thirtyDaysAgo.toISOString()).order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });
  let lowStockItemsQuery = supabase.from("v_low_stock").select("medicine_id, name, unit_label, total_quantity_on_hand, reorder_level").order("total_quantity_on_hand").limit(8);
  let expiringItemsQuery = supabase.from("v_expiring_batches").select("batch_id, medicine_name, days_to_expiry").lte("days_to_expiry", 30).order("days_to_expiry").limit(8);
  let recentSalesQuery = supabase
    .from("sales")
    .select(
      "id, sale_number, sale_date, total, amount_paid, payment_mode, customer_id, customers(name, phone, credit_balance), sale_items(quantity, medicines(name, prescription_required))",
    )
    .eq("status", "completed")
    .order("sale_date", { ascending: false })
    .limit(6);
  // Cash that left the drawer today, for the evening count: walk-in refunds (a customer's return credits their udhaar
  // instead), cash expenses, and customer payments received (how those were paid is not recorded).
  let returnsQuery = supabase
    .from("sale_returns")
    .select("total_refund, sales!inner(customer_id, status)")
    .gte("return_date", todayISO);
  let cashExpensesQuery = supabase.from("expenses").select("amount").eq("payment_mode", "cash").gte("expense_date", todayISO);
  let udhaarPaymentsQuery = supabase.from("customer_credit_transactions").select("amount").eq("type", "payment").gte("created_at", todayISO);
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
    expiring60CountQuery = expiring60CountQuery.eq("store_id", storeId);
    lowStockItemsQuery = lowStockItemsQuery.eq("store_id", storeId);
    expiringItemsQuery = expiringItemsQuery.eq("store_id", storeId);
    recentSalesQuery = recentSalesQuery.eq("store_id", storeId);
    returnsQuery = returnsQuery.eq("store_id", storeId);
    cashExpensesQuery = cashExpensesQuery.eq("store_id", storeId);
    udhaarPaymentsQuery = udhaarPaymentsQuery.eq("store_id", storeId);
    medicineCountQuery = medicineCountQuery.eq("store_id", storeId);
    stockBatchCountQuery = stockBatchCountQuery.eq("store_id", storeId);
    purchaseCountQuery = purchaseCountQuery.eq("store_id", storeId);
    totalSalesCountQuery = totalSalesCountQuery.eq("store_id", storeId);
    customerCountQuery = customerCountQuery.eq("store_id", storeId);
  }

  const [
    { count: lowStockCount },
    { count: expiringCount },
    { count: expiring60Count },
    { data: todaySales },
    { data: creditCustomers },
    { data: monthSales },
    { data: lowStockItems },
    { data: expiringItems },
    { data: recentSales },
    { data: saleReturns },
    { data: cashExpenses },
    { data: udhaarPayments },
    { count: medicineCount },
    { count: stockBatchCount },
    { count: purchaseCount },
    { count: totalSalesCount },
    { count: customerCount },
  ] = await Promise.all([
    lowStockQuery,
    expiringCountQuery,
    expiring60CountQuery,
    todaySalesQuery,
    creditCustomersQuery,
    monthSalesQuery,
    lowStockItemsQuery,
    expiringItemsQuery,
    recentSalesQuery.returns<RecentSale[]>(),
    returnsQuery.returns<{ total_refund: number; sales: { customer_id: number | null; status: string } | null }[]>(),
    cashExpensesQuery.returns<{ amount: number }[]>(),
    udhaarPaymentsQuery.returns<{ amount: number }[]>(),
    medicineCountQuery,
    stockBatchCountQuery,
    purchaseCountQuery,
    totalSalesCountQuery,
    customerCountQuery,
  ]);

  const counter = summarizeCounter(todaySales as CounterSale[]);
  const totalCredit = (creditCustomers ?? []).reduce((sum, customer) => sum + Number(customer.credit_balance), 0);

  // Bucket by *IST* calendar date. The buckets start at IST midnight, which
  // is 18:30 UTC of the previous day, so keying them with toISOString() put
  // every bucket one day behind its sales — today's sales never showed up
  // and the chart read ₹0 while "Today's sales" didn't.
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istDateKey = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  const totalByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();
  for (const sale of monthSales ?? []) {
    const key = istDateKey(new Date(sale.sale_date));
    totalByDay.set(key, (totalByDay.get(key) ?? 0) + Number(sale.total));
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
  }
  const trend: TrendPoint[] = Array.from({ length: 30 }, (_, index) => {
    const dayStart = new Date(thirtyDaysAgo.getTime() + index * 24 * 60 * 60 * 1000);
    const dateISO = istDateKey(dayStart);
    return {
      date: dateISO,
      label: new Date(`${dateISO}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      total: totalByDay.get(dateISO) ?? 0,
      count: countByDay.get(dateISO) ?? 0,
    };
  });
  const yesterdayTotal = totalByDay.get(istDateKey(new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000))) ?? 0;
  const changePct = percentChange(counter.totalSales, yesterdayTotal);

  const cashRefunds = (saleReturns ?? [])
    .filter((r) => r.sales && r.sales.customer_id === null && r.sales.status !== "cancelled")
    .reduce((sum, r) => sum + Number(r.total_refund), 0);
  const cashExpensesTotal = (cashExpenses ?? []).reduce((sum, r) => sum + Number(r.amount), 0);
  // Payments are stored as a negative delta against the balance.
  const udhaarCollected = (udhaarPayments ?? []).reduce((sum, r) => sum + Math.abs(Number(r.amount)), 0);

  const istTime = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const activityRows: ActivityRow[] = (recentSales ?? []).map((sale) => {
    const items = sale.sale_items ?? [];
    const names = items.map((i) => (i.medicines ? `${i.medicines.name} (${i.quantity})` : "")).filter(Boolean);
    const total = Number(sale.total);
    const collected = Math.min(Math.max(Number(sale.amount_paid), 0), total);
    return {
      id: sale.id,
      saleNumber: sale.sale_number,
      timeLabel: istTime(sale.sale_date),
      dateLabel: formatDateTime(sale.sale_date),
      total,
      due: sale.payment_mode === "credit" ? Math.round((total - collected) * 100) / 100 : 0,
      mode: sale.payment_mode,
      customerId: sale.customer_id,
      customerName: sale.customers?.name ?? null,
      phone: sale.customers?.phone ?? null,
      customerBalance: Number(sale.customers?.credit_balance ?? 0),
      itemsText: names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : ""),
      rx: items.some((i) => i.medicines?.prescription_required),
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

  // Same gate the Inventory/Purchases pages use for their add/import buttons —
  // staff and accountant accounts still see the checklist but get a plain link.
  const canEdit = profile ? canEditInventory(profile.role) : false;
  const canSeeCost = profile ? canViewPurchaseCost(profile.role) : false;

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

  const lowItems = (lowStockItems ?? []).map((item) => ({
    medicineId: item.medicine_id,
    name: item.name,
    unit: item.unit_label,
    qty: item.total_quantity_on_hand,
    reorder: item.reorder_level,
  }));
  const expiringList = (expiringItems ?? []).map((item) => ({ batchId: item.batch_id, name: item.medicine_name, days: item.days_to_expiry }));

  return (
    <div className="flex flex-col gap-3.5">
      <DashboardHeader
        greeting={t(greetingKey(getISTHour(now)))}
        userName={profile?.full_name ?? ""}
        storeName={profile?.store?.name ?? ""}
      />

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

      <DashboardActionHub storeId={storeId ?? 0} canEdit={canEdit} />

      <DashboardCounterCard
        storeId={storeId ?? 0}
        totalSales={counter.totalSales}
        billCount={counter.billCount}
        averageBill={counter.averageBill}
        cash={counter.cash}
        online={Math.round((counter.upi + counter.card) * 100) / 100}
        upiBills={counter.upiBills}
        onCredit={counter.onCredit}
        changePct={changePct}
        tally={{ cashRefunds, cashExpenses: cashExpensesTotal, udhaarCollected }}
        marginSlot={
          canSeeCost && storeId && counter.billCount > 0 ? (
            <Suspense fallback={null}>
              <DashboardMarginChip storeId={storeId} startOfTodayISO={todayISO} />
            </Suspense>
          ) : null
        }
      />

      <DashboardKpiDeck
        lowStockCount={lowStockCount ?? 0}
        lowItems={lowItems}
        expiring30={expiringCount ?? 0}
        nearExpiry={Math.max(0, (expiring60Count ?? 0) - (expiringCount ?? 0))}
        expiringItems={expiringList}
        udhaarTotal={totalCredit}
        udhaarAccounts={(creditCustomers ?? []).length}
      />

      {storeId && hasSale ? (
        <Suspense fallback={null}>
          <DashboardRefillStrip storeId={storeId} />
        </Suspense>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-2">
        <DashboardTrendCard data={trend} />
        <DashboardActivityStream rows={activityRows} storeName={profile?.store?.name ?? ""} />
      </div>
    </div>
  );
}
