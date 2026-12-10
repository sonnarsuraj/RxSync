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
import { LicenceReminderCard } from "@/components/licence-reminder-card";
import { OfflineStockIssuesSlot } from "@/components/offline-stock-issues-slot";
import { BusinessPulse } from "@/components/business-pulse";
import { loadFollowUps, NO_FOLLOW_UPS } from "@/lib/follow-ups";
import { SupportWhatsAppLink, WhatsAppIcon } from "@/components/support-whatsapp";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSmartStrip } from "@/components/dashboard/dashboard-smart-strip";
import { DashboardInsightsCard } from "@/components/dashboard/dashboard-insights-card";
import { DesktopDashboardClient } from "./desktop-dashboard-client";
import { HubRefillsPanel, RefillsAttentionPill, RefillsAttentionText } from "./components/desktop-refills";
import { DesktopProfitLine } from "./components/desktop-profit";
import { ExpiredShelfAlert, type ExpiredShelf } from "@/components/expired-shelf-alert";
import { DashboardAutoRefresh, DashboardUpdatedStamp } from "@/components/dashboard-live-refresh";
import { loadExpiredShelf } from "@/lib/expired-shelf";
import { canWriteCompliance } from "@/lib/compliance-access";
import { getCurrentProfile, canEditInventory, canSetOpeningBalance, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatDateTime } from "@/lib/utils";
import { getStartOfTodayIST, getISTHour, todayKeyIST } from "@/lib/date-utils";
import { computeStoreReadiness } from "@/lib/store-readiness";
import { percentChange, summarizeCounter, type CounterSale } from "@/lib/dashboard-counter";
import { buildDailySeries, buildHourlyRush, summarizeRxRegister, type RxAudit, type RxBill } from "@/lib/dashboard-desktop";
import { cookies } from "next/headers";
import { todayIST } from "@/lib/cash-book";
import { dismissBillPrompt, dismissOnboarding, dismissQrPrompt } from "@/lib/actions/ui";

function greetingKey(hour: number) {
  if (hour < 12) return "greetingMorning";
  if (hour < 17) return "greetingAfternoon";
  return "greetingEvening";
}

const NO_EXPIRED: ExpiredShelf = { batches: 0, units: 0, value: null, items: [] };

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
  const tDesk = await getTranslations("DashboardDesktop");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const now = new Date();
  const startOfToday = getStartOfTodayIST(now);
  const thirtyDaysAgo = new Date(startOfToday);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
  // The desktop revenue chart offers 7/30/90 days, so one read covers 90 and the 30-day views slice from it.
  const ninetyDaysAgo = new Date(startOfToday);
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 89);
  const RX_BILL_CAP = 500;

  const storeId = profile?.store_id;
  const todayISO = startOfToday.toISOString();

  let lowStockQuery = supabase.from("v_low_stock").select("*", { count: "exact", head: true });
  // "Expiring" means not yet expired (0..N days). Already-expired stock on the shelf has its own red alert
  // (loadExpiredShelf below); it used to be counted in here, mixed with "expires in 3 weeks".
  let expiringCountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).gte("days_to_expiry", 0).lte("days_to_expiry", 30);
  let expiring60CountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).gte("days_to_expiry", 0).lte("days_to_expiry", 60);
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
    let q = supabase
      .from("sales")
      .select("sale_date, total, amount_paid, payment_mode, cash_portion")
      .eq("status", "completed")
      .gte("sale_date", ninetyDaysAgo.toISOString())
      .order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });
  let lowStockItemsQuery = supabase.from("v_low_stock").select("medicine_id, name, unit_label, total_quantity_on_hand, reorder_level").order("total_quantity_on_hand").limit(8);
  let expiringItemsQuery = supabase.from("v_expiring_batches").select("batch_id, medicine_name, days_to_expiry").gte("days_to_expiry", 0).lte("days_to_expiry", 30).order("days_to_expiry").limit(8);
  let expiring90CountQuery = supabase.from("v_expiring_batches").select("*", { count: "exact", head: true }).gte("days_to_expiry", 0).lte("days_to_expiry", 90);
  // Batches 31-90 days from expiry: usually still returnable to the distributor for credit.
  let returnWindowQuery = supabase
    .from("v_expiring_batches")
    .select("batch_id, medicine_name, batch_no, days_to_expiry, quantity_on_hand")
    .gt("days_to_expiry", 30)
    .lte("days_to_expiry", 90)
    .order("days_to_expiry")
    .limit(8);
  // Prescription bills of the last 90 days, for the desktop "Rx register" check (doctor name + registration number).
  let rxBillsQuery = supabase
    .from("sales")
    .select("id, sale_number, sale_date, doctor_name, doctor_reg_no, sale_items!inner(medicines!inner(prescription_required))")
    .eq("status", "completed")
    .eq("sale_items.medicines.prescription_required", true)
    .gte("sale_date", ninetyDaysAgo.toISOString())
    .order("sale_date", { ascending: false })
    .limit(RX_BILL_CAP);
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
  let supplierCashQuery = supabase.from("supplier_payable_transactions").select("amount").or("type.eq.payment,and(type.eq.adjustment,reversal_of.not.is.null)").eq("payment_mode", "cash").gte("created_at", todayISO);
  let purchaseCashQuery = supabase.from("purchases").select("amount_paid").eq("payment_mode", "cash").eq("purchase_date", todayIST());
  let udhaarPaymentsQuery = supabase.from("customer_credit_transactions").select("amount").eq("type", "payment").gte("created_at", todayISO);
  // The first-run checklist only asks "is there at least one?": read one id, not an exact count over the whole table
  // (a count of every sale the store ever made, on every dashboard visit).
  let medicineCountQuery = supabase.from("medicines").select("id");
  // select("id"), never "*": medicine_batches has column-level grants (RX-006,
  // purchase_price hidden), so "*" is refused outright and the check came back
  // empty — the "opening stock" checklist step could never tick.
  let stockBatchCountQuery = supabase.from("medicine_batches").select("id").gt("quantity_on_hand", 0);
  let purchaseCountQuery = supabase.from("purchases").select("id");
  let totalSalesCountQuery = supabase.from("sales").select("id");
  let customerCountQuery = supabase.from("customers").select("id");
  // What the store owes its suppliers (payable_balance > 0), next to udhaar (what customers owe it).
  const payablesQuery = fetchAllRows((from, to) => {
    let q = supabase.from("suppliers").select("payable_balance").gt("payable_balance", 0).order("id");
    if (storeId) q = q.eq("store_id", storeId);
    return q.range(from, to);
  });

  if (storeId) {
    lowStockQuery = lowStockQuery.eq("store_id", storeId);
    expiringCountQuery = expiringCountQuery.eq("store_id", storeId);
    expiring60CountQuery = expiring60CountQuery.eq("store_id", storeId);
    expiring90CountQuery = expiring90CountQuery.eq("store_id", storeId);
    returnWindowQuery = returnWindowQuery.eq("store_id", storeId);
    rxBillsQuery = rxBillsQuery.eq("store_id", storeId);
    lowStockItemsQuery = lowStockItemsQuery.eq("store_id", storeId);
    expiringItemsQuery = expiringItemsQuery.eq("store_id", storeId);
    recentSalesQuery = recentSalesQuery.eq("store_id", storeId);
    returnsQuery = returnsQuery.eq("store_id", storeId);
    cashExpensesQuery = cashExpensesQuery.eq("store_id", storeId);
    udhaarPaymentsQuery = udhaarPaymentsQuery.eq("store_id", storeId);
    supplierCashQuery = supplierCashQuery.eq("store_id", storeId);
    purchaseCashQuery = purchaseCashQuery.eq("store_id", storeId);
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
    { data: supplierCashRows },
    { data: purchaseCashRows },
    { data: anyMedicine },
    { data: anyStockBatch },
    { data: anyPurchase },
    { data: anySale },
    { data: anyCustomer },
    { count: expiring90Count },
    { data: returnWindowItems },
    { data: rxBills },
    { data: payableSuppliersRows },
    expiredShelf,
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
    supplierCashQuery.returns<{ amount: number }[]>(),
    purchaseCashQuery.returns<{ amount_paid: number }[]>(),
    // .limit(1) here, after the store filter above (filters can't follow a limit).
    medicineCountQuery.limit(1),
    stockBatchCountQuery.limit(1),
    purchaseCountQuery.limit(1),
    totalSalesCountQuery.limit(1),
    customerCountQuery.limit(1),
    expiring90CountQuery,
    returnWindowQuery.returns<{ batch_id: number; medicine_name: string; batch_no: string | null; days_to_expiry: number; quantity_on_hand: number }[]>(),
    rxBillsQuery.returns<RxBill[]>(),
    payablesQuery,
    storeId && profile ? loadExpiredShelf(supabase, storeId, canViewPurchaseCost(profile.role)) : Promise.resolve(NO_EXPIRED),
  ]);

  const counter = summarizeCounter(todaySales as CounterSale[]);
  const totalCredit = (creditCustomers ?? []).reduce((sum, customer) => sum + Number(customer.credit_balance), 0);
  const payableTotal = Math.round((payableSuppliersRows ?? []).reduce((sum, s) => sum + Number(s.payable_balance), 0) * 100) / 100;
  const payableSuppliers = (payableSuppliersRows ?? []).length;
  // When these figures were read: the "Updated" stamp, and what the auto-refresh counts from.
  const renderedAt = now.toISOString();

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
  // Cash paid to suppliers leaves the drawer like a cash expense (a failed query, e.g. before the migration, adds 0).
  const cashExpensesTotal =
    (cashExpenses ?? []).reduce((sum, r) => sum + Number(r.amount), 0) +
    Math.max(0, -(supplierCashRows ?? []).reduce((sum, r) => sum + Number(r.amount), 0)) +
    (purchaseCashRows ?? []).reduce((sum, r) => sum + Number(r.amount_paid), 0);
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
      due:
        sale.payment_mode === "credit"
          ? Math.min(Math.round((total - collected) * 100) / 100, Math.max(Number(sale.customers?.credit_balance ?? 0), 0))
          : 0,
      mode: sale.payment_mode,
      customerId: sale.customer_id,
      customerName: sale.customers?.name ?? null,
      phone: sale.customers?.phone ?? null,
      customerBalance: Number(sale.customers?.credit_balance ?? 0),
      itemsText: names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : ""),
      rx: items.some((i) => i.medicines?.prescription_required),
    };
  });

  const hasMedicine = (anyMedicine ?? []).length > 0;
  const hasPurchase = (anyPurchase ?? []).length > 0;
  // Stock can arrive without a purchase (Excel import with opening stock),
  // and a store that sold out of a recorded purchase still has stocked up —
  // either one completes the "opening stock" step, so an import-first store
  // isn't nagged to record a purchase (or add a supplier) it doesn't need.
  const hasStock = (anyStockBatch ?? []).length > 0 || hasPurchase;
  const hasSale = (anySale ?? []).length > 0;

  const cookieStore = await cookies();
  // Per store (an old browser-wide "skip" cookie is deliberately ignored: it used to hide the checklist for every new store).
  const skipOnboarding = !!storeId && cookieStore.get(`rxsync_skip_onboarding_${storeId}`)?.value === "1";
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
          {/* Three ways in. Import first: a store with a real medicine list gets there in one go. */}
          <ImportMedicinesDialog trigger={<Button size="sm" className="w-full">{tInv("importMedicines")}</Button>} />
          <MedicineFormDialog trigger={<Button size="sm" variant="outline" className="w-full">{t("quickActionInventory")}</Button>} />
          <Button
            size="sm"
            variant="outline"
            render={
              <a
                href={buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, t("checklistSetupMsg", { store: profile?.store?.name ?? "" }))}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            nativeButton={false}
            className="w-full gap-2 border-[#25D366]/50 text-[#128C7E] hover:bg-[#25D366]/10 dark:text-[#25D366]"
          >
            <WhatsAppIcon className="size-4 shrink-0" />
            <span className="truncate">{t("checklistSetupForMe")}</span>
          </Button>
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
          {hasMedicine ? (
            <Button size="sm" render={<Link href="/dashboard/inventory/opening-stock" />} nativeButton={false} className="w-full">
              {t("checklistOpeningStock")}
            </Button>
          ) : null}
          <Button size="sm" variant={hasMedicine ? "outline" : "default"} render={<Link href="/dashboard/purchases/new" />} nativeButton={false} className="w-full">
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

  // Free trial clock, said plainly where a new owner is looking (the header badge has the detail).
  const trialDisplay = profile?.store ? getSubscriptionDisplay(profile.store) : null;
  const trialDaysLeft = trialDisplay?.isTrial && trialDisplay.daysRemaining !== null ? trialDisplay.daysRemaining : null;

  const activeStepIndex = steps.findIndex(s => !s.done);
  const stepsDone = steps.filter((s) => s.done).length;
  // Optional tip (not a step, so it never blocks the checklist): a store that already runs an udhaar notebook can bring
  // its customers and balances over in one go. Shown only while it has no customers yet.
  const showCustomerImportTip = (anyCustomer ?? []).length === 0 && !!profile && canSetOpeningBalance(profile.role);

  // Store readiness (owner only, when not already showing the 3-step first-run checklist and not dismissed).
  let readinessCard: React.ReactNode = null;
  if (!isNewStore && !skipOnboarding && storeId && profile?.role === "owner") {
    const [
      { data: storeSetup },
      { count: stockedCount },
      { count: missingPriceCount },
      { count: supplierCount },
      { count: staffCount },
    ] = await Promise.all([
      supabase
        .from("stores")
        .select("gstin, drug_license_no, address, phone")
        .eq("id", storeId)
        .maybeSingle<{ gstin: string | null; drug_license_no: string | null; address: string | null; phone: string | null }>(),
      supabase
        .from("medicine_batches")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .gt("quantity_on_hand", 0),
      supabase
        .from("medicines")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("is_active", true)
        .lte("selling_price", 0),
      supabase.from("suppliers").select("id", { count: "exact", head: true }).eq("store_id", storeId),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("is_active", true)
        .neq("role", "owner"),
    ]);
    const readiness = computeStoreReadiness({
      hasGstinOrDl: Boolean(storeSetup?.gstin?.trim() || storeSetup?.drug_license_no?.trim()),
      hasAddress: Boolean(storeSetup?.address?.trim()),
      hasPaperSizeChosen: Boolean(cookieStore.get("rx_invoice_paper")?.value),
      stockedMedicineCount: stockedCount ?? 0,
      missingPriceCount: missingPriceCount ?? 0,
      supplierCount: supplierCount ?? 0,
      staffCount: staffCount ?? 0,
      hasPhoneOrWhatsapp: Boolean(storeSetup?.phone?.trim()),
    });
    if (!readiness.allDone) {
      readinessCard = (
        <Card className="border-primary/25 bg-card shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="text-base">{t("readinessTitle")}</CardTitle>
              <p className="text-xs text-muted-foreground">
                {t("readinessProgress", { done: readiness.doneCount, total: readiness.totalCount })}
              </p>
            </div>
            <form action={dismissOnboarding}>
              <Button type="submit" variant="ghost" size="sm" className="text-xs text-muted-foreground">
                {t("checklistSkip")}
              </Button>
            </form>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {readiness.items.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs transition-colors hover:bg-muted"
              >
                {item.done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className={item.done ? "text-muted-foreground line-through" : "font-medium text-foreground"}>
                  {t(`readinessItems.${item.id}`)}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      );
    }
  }

  // Closing-time Galla prompt (after 8 PM IST if today's cash_book_days is not saved/locked yet).
  let gallaPrompt: React.ReactNode = null;
  if (storeId && hasSale && canSeeCost && getISTHour(now) >= 20) {
    const todayKey = todayKeyIST();
    const { data: cashDay } = await supabase
      .from("cash_book_days")
      .select("day, locked_at")
      .eq("store_id", storeId)
      .eq("day", todayKey)
      .maybeSingle<{ day: string; locked_at: string | null }>();
    if (!cashDay) {
      gallaPrompt = (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-400/30 dark:bg-amber-400/15">
          <div className="min-w-0">
            <p className="font-semibold text-amber-950 dark:text-amber-100">{t("gallaClosingTitle")}</p>
            <p className="text-xs text-amber-800 dark:text-amber-200">{t("gallaClosingDesc")}</p>
          </div>
          <Button size="sm" render={<Link href="/dashboard/accounts/cash-book" />} nativeButton={false}>
            {t("countGalla")}
          </Button>
        </div>
      );
    }
  }

  const lowItems = (lowStockItems ?? []).map((item) => ({
    medicineId: item.medicine_id,
    name: item.name,
    unit: item.unit_label,
    qty: item.total_quantity_on_hand,
    reorder: item.reorder_level,
  }));
  const expiringList = (expiringItems ?? []).map((item) => ({ batchId: item.batch_id, name: item.medicine_name, days: item.days_to_expiry }));

  const ownerFirstName = (profile?.full_name ?? "").trim().split(/\s+/)[0] ?? "";
  const storeLabel = profile?.store?.name?.trim() || "your store";

  const checklistCard = (
    isNewStore ? (
      <Card className="border-primary/20 bg-primary/5 relative">
        <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
          <div className="min-w-0">
            <CardTitle className="text-lg font-bold leading-snug tracking-tight sm:text-xl">
              {ownerFirstName ? t("firstRunTitle", { name: ownerFirstName, store: storeLabel }) : t("firstRunTitleNoName", { store: storeLabel })}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">{t("firstRunSub")}</p>
          </div>
          <form action={dismissOnboarding} className="shrink-0">
            <Button type="submit" variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground hover:text-foreground">
              {t("firstRunSkip")}
            </Button>
          </form>
        </CardHeader>
        <CardContent>
          {trialDaysLeft !== null ? <p className="mb-3 text-xs font-medium text-muted-foreground">{t("checklistTrial", { days: trialDaysLeft })}</p> : null}
          <div className="mb-4 flex items-center gap-3" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={stepsDone} aria-label={t("checklistProgress", { done: stepsDone, total: steps.length })}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-primary/15">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round((stepsDone / steps.length) * 100)}%` }} />
            </div>
            <span className="shrink-0 text-xs font-medium text-muted-foreground">{t("checklistProgress", { done: stepsDone, total: steps.length })}</span>
          </div>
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
                  {/* Every step says what it is, so the whole path is visible from the start; only the current one has buttons. */}
                  {!isPast && (
                    <div className="pl-7 pr-2">
                      <p className="mb-3 text-xs text-muted-foreground">{t(item.descKey)}</p>
                      {isActive ? item.actions : null}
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
          <div className="mt-3 border-t border-primary/15 pt-3">
            <SupportWhatsAppLink variant="text" labelKey="supportSetup" storeName={profile?.store?.name ?? ""} note="I need help setting up my store." />
          </div>
        </CardContent>
      </Card>
    ) : readinessCard
  );


  // ---- Desktop view (>= 1024px): everything below is derived from the rows already read above ----
  const series = buildDailySeries(monthSales ?? [], 90, startOfToday);
  const sales30 = (monthSales ?? []).filter((sale) => new Date(sale.sale_date) >= thirtyDaysAgo);
  const counter30 = summarizeCounter(sales30 as CounterSale[]);
  const hours = buildHourlyRush(sales30);
  const rxRegister = summarizeRxRegister(rxBills ?? []);
  const rxAudit: RxAudit = {
    ...rxRegister,
    dates: Object.fromEntries(rxRegister.missing.map((bill) => [bill.id, formatDateTime(bill.sale_date)])),
    capped: (rxBills ?? []).length >= RX_BILL_CAP,
  };
  const returnWindowCount = Math.max(0, (expiring90Count ?? 0) - (expiringCount ?? 0));
  const returnItems = (returnWindowItems ?? []).map((item) => ({
    batchId: item.batch_id,
    name: item.medicine_name,
    batchNo: item.batch_no,
    days: item.days_to_expiry,
    qty: item.quantity_on_hand,
  }));
  const refillsReady = !!storeId && hasSale;
  const followUps = storeId ? await loadFollowUps(supabase, storeId) : NO_FOLLOW_UPS;

  // An owner who already bills but has no payment QR saved: bills print without one and nothing says so. A gentle,
  // dismissible banner (14 days) that opens the right Settings screen.
  let qrPrompt: React.ReactNode = null;
  if (storeId && hasSale && profile?.role === "owner") {
    const billDismissed = cookieStore.get(`rxsync_bill_prompt_${storeId}`)?.value === "1";
    const qrDismissed = cookieStore.get(`rxsync_qr_prompt_${storeId}`)?.value === "1";
    if (!billDismissed || !qrDismissed) {
      const { data: setup } = await supabase
        .from("stores")
        .select("gstin, drug_license_no, address, upi_qr_payload, upi_qr_image")
        .eq("id", storeId)
        .maybeSingle<{ gstin: string | null; drug_license_no: string | null; address: string | null; upi_qr_payload: string | null; upi_qr_image: string | null }>();
      if (setup) {
        const tc = await getTranslations("Common");
        // Printed on every bill, so this comes first. One banner at a time: the QR one follows once these are filled in.
        const missingBill = [
          !setup.drug_license_no?.trim() ? tc("billMissingLicence") : null,
          !setup.gstin?.trim() ? tc("billMissingGstin") : null,
          !setup.address?.trim() ? tc("billMissingAddress") : null,
        ].filter((x): x is string => Boolean(x));
        const banner = (title: string, text: string, addLabel: string, href: string, dismiss: () => Promise<void>) => (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{title}</p>
              <p className="text-xs text-muted-foreground">{text}</p>
            </div>
            <Button size="sm" render={<Link href={href} />} nativeButton={false}>
              {addLabel}
            </Button>
            <form action={dismiss}>
              <Button type="submit" variant="ghost" size="sm" className="text-xs text-muted-foreground">
                {tc("qrBannerLater")}
              </Button>
            </form>
          </div>
        );
        if (missingBill.length > 0 && !billDismissed) {
          qrPrompt = banner(tc("billBannerTitle"), tc("billBannerText", { items: missingBill.join(", ") }), tc("billBannerAdd"), "/dashboard/settings?tab=store", dismissBillPrompt);
        } else if (!setup.upi_qr_payload && !setup.upi_qr_image && !qrDismissed) {
          qrPrompt = banner(tc("qrBannerTitle"), tc("qrBannerText"), tc("qrBannerAdd"), "/dashboard/settings?tab=payments", dismissQrPrompt);
        }
      }
    }
  }

  // A store that has never made a bill sees a focused welcome and the three first steps, not a wall of empty charts.
  // Only for a store with no sale at all (a store that merely ran out of stock keeps its normal dashboard); "Skip for
  // now" brings the normal dashboard back.
  if (isNewStore && !hasSale && checklistCard) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        {/* Phones: the same collapsed header as the normal dashboard home (greeting + floating buttons), so the page title is
            never squeezed to "D.." between the trial badge and the buttons. Desktop already has room. */}
        <div className="lg:hidden">
          <DashboardHeader greeting={t(greetingKey(getISTHour(now)))} userName={profile?.full_name ?? ""} storeName={profile?.store?.name ?? ""} />
        </div>
        {checklistCard}
      </div>
    );
  }

  const canRecordDisposal = profile ? canWriteCompliance(profile.role) : false;

  return (
    <div className="flex flex-col gap-3.5">
      {/* One refresh controller for the page (both layouts are mounted; CSS shows one). */}
      <DashboardAutoRefresh renderedAt={renderedAt} />
      {gallaPrompt}
      {qrPrompt}
      <Suspense fallback={null}>
        <OfflineStockIssuesSlot storeId={storeId ?? null} canEdit={canEdit} />
      </Suspense>
      {/* ======= Desktop & laptop (>= 1024px): the new multi-chart dashboard ======= */}
      <div className="hidden lg:block">
        {checklistCard ? <div className="mb-5">{checklistCard}</div> : null}
        <Suspense fallback={null}>
          <LicenceReminderCard />
        </Suspense>
        <DesktopDashboardClient
          storeId={storeId ?? 0}
          storeName={profile?.store?.name ?? ""}
          greeting={t(greetingKey(getISTHour(now)))}
          userName={profile?.full_name ?? ""}
          canEdit={canEdit}
          totalSales={counter.totalSales}
          billCount={counter.billCount}
          changePct={changePct}
          lowStockCount={lowStockCount ?? 0}
          expiring30={expiringCount ?? 0}
          returnWindowCount={returnWindowCount}
          udhaarTotal={totalCredit}
          udhaarAccounts={(creditCustomers ?? []).length}
          payableTotal={payableTotal}
          payableSuppliers={payableSuppliers}
          profitSlot={
            canSeeCost && storeId && counter.billCount > 0 ? (
              <Suspense key="desktop-profit" fallback={null}>
                <DesktopProfitLine storeId={storeId} startOfTodayISO={todayISO} />
              </Suspense>
            ) : null
          }
          expiredShelf={expiredShelf}
          canRecordDisposal={canRecordDisposal}
          renderedAt={renderedAt}
          series={series}
          mix={{ cash: counter30.cash, upi: counter30.upi, card: counter30.card, credit: counter30.onCredit, billedTotal: counter30.totalSales }}
          hours={hours}
          activityRows={activityRows}
          lowItems={lowItems}
          returnItems={returnItems}
          tally={{ cashSales: counter.cash, cashRefunds, cashExpenses: cashExpensesTotal, udhaarCollected }}
          rxAudit={rxAudit}
          followUps={followUps}
          pulseSlot={
            <Suspense key="business-pulse" fallback={null}>
              <BusinessPulse />
            </Suspense>
          }
          refillsText={
            refillsReady ? (
              <Suspense key="refills-text" fallback={null}>
                <RefillsAttentionText storeId={storeId} />
              </Suspense>
            ) : null
          }
          refillsPill={
            refillsReady ? (
              <Suspense key="refills-pill" fallback={null}>
                <RefillsAttentionPill storeId={storeId} />
              </Suspense>
            ) : null
          }
          refillsPanel={
            refillsReady ? (
              <Suspense
                fallback={
                  <div className="flex flex-col gap-3 px-5 py-4">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                }
              >
                <HubRefillsPanel storeId={storeId} storeName={profile?.store?.name ?? ""} />
              </Suspense>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">{tDesk("refillsEmpty")}</div>
            )
          }
        />
      </div>

      {/* ======= Phones & tablets (< 1024px): the approved dashboard, unchanged ======= */}
      <div className="flex flex-col gap-3.5 lg:hidden">
        <DashboardHeader
          greeting={t(greetingKey(getISTHour(now)))}
          userName={profile?.full_name ?? ""}
          storeName={profile?.store?.name ?? ""}
        />

        <Suspense fallback={null}>
          <LicenceReminderCard />
        </Suspense>

        {checklistCard}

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

        <ExpiredShelfAlert data={expiredShelf} canRecordDisposal={canRecordDisposal} />

        <DashboardKpiDeck
          lowStockCount={lowStockCount ?? 0}
          lowItems={lowItems}
          expiring30={expiringCount ?? 0}
          nearExpiry={Math.max(0, (expiring60Count ?? 0) - (expiringCount ?? 0))}
          expiringItems={expiringList}
          udhaarTotal={totalCredit}
          udhaarAccounts={(creditCustomers ?? []).length}
          payableTotal={payableTotal}
          payableSuppliers={payableSuppliers}
          expiredCount={expiredShelf.batches}
        />

        {storeId && hasSale ? (
          <Suspense fallback={null}>
            <DashboardRefillStrip storeId={storeId} />
          </Suspense>
        ) : null}

        <DashboardSmartStrip rxAudit={rxAudit} returnWindowCount={returnWindowCount} />

        <DashboardInsightsCard mix={{ cash: counter30.cash, upi: counter30.upi, card: counter30.card, credit: counter30.onCredit }} hours={hours} />

        <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2">
          <DashboardTrendCard data={trend} />
          <DashboardActivityStream rows={activityRows} storeName={profile?.store?.name ?? ""} />
        </div>

        <DashboardUpdatedStamp renderedAt={renderedAt} className="mx-auto py-1" />
      </div>
    </div>
  );
}
