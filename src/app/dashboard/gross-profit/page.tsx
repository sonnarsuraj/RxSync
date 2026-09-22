import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { computeLineGst } from "@/lib/gst-calculations";
import { resolveDateRange } from "@/lib/utils";
import { GrossProfitClient } from "./client";

export default async function GrossProfitPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;
  const { startDate, endDate, validDays } = resolveDateRange(searchParams, 7);

  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  // Every figure on this page is profit/margin, derived from cost data that's
  // now masked to null at the DB layer for this role (RX-006 fix) — showing
  // the page with a silently-zeroed cost would render an inflated, wrong
  // margin instead of just a missing number, worse than not showing it at
  // all. Redirect rather than render a misleading page.
  if (!profile || !canViewPurchaseCost(profile.role)) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  // batch_id only, not an embedded medicine_batches(purchase_price) — see
  // reports/page.tsx's identical comment (RX-006 fix, 2026-09-22 migration):
  // that column is masked to non-cost-visible roles via v_medicine_batches,
  // and PostgREST embeds don't resolve through views. Fetched separately
  // below and merged in JS by batch_id.
  let query = supabase
    .from("sale_items")
    .select(
      "sale_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_number, sale_date, status, customers(area)), medicines(name, company)",
    )
    .eq("sales.status", "completed")
    .gte("sales.sale_date", startDate.toISOString())
    .lte("sales.sale_date", endDate.toISOString());

  if (profile?.store_id) {
    query = query.eq("sales.store_id", profile.store_id);
  }

  let expensesQuery = supabase
    .from("expenses")
    .select("amount")
    .gte("expense_date", startDate.toISOString())
    .lte("expense_date", endDate.toISOString());

  if (profile?.store_id) {
    expensesQuery = expensesQuery.eq("store_id", profile.store_id);
  }

  // Independent tables (sale_items vs expenses), fired together — this used
  // to be two sequential round-trips (expensesQuery awaited on its own,
  // ~100 lines of sale_items processing later) with nothing between them
  // actually depending on the earlier query, matching the batching already
  // done on reports/page.tsx and daily-collection/page.tsx for the same
  // report-page family.
  const [{ data: saleItemsBreakdown }, { data: expensesData }] = await Promise.all([
    query.returns<
      {
        sale_id: number;
        batch_id: number | null;
        quantity: number;
        free_quantity: number;
        unit_price: number;
        discount_percent: number;
        gst_percent: number;
        sales: { sale_number: string | null; sale_date: string; status: string; customers: { area: string | null } | null };
        medicines: { name: string; company: string | null } | null;
      }[]
    >(),
    expensesQuery.returns<{ amount: number }[]>(),
  ]);

  // purchase_price per batch for the COGS calc below — see reports/page.tsx's
  // identical comment. Comes back null for roles without cost visibility.
  const breakdownBatchIds = Array.from(
    new Set((saleItemsBreakdown ?? []).map((item) => item.batch_id).filter((id): id is number => id !== null)),
  );
  const batchCostById = new Map<number, number>();
  if (breakdownBatchIds.length > 0) {
    const { data: batchCosts } = await supabase
      .from("v_medicine_batches")
      .select("id, purchase_price")
      .in("id", breakdownBatchIds)
      .returns<{ id: number; purchase_price: number | null }[]>();
    for (const row of batchCosts ?? []) {
      if (row.purchase_price !== null) batchCostById.set(row.id, row.purchase_price);
    }
  }

  // qty is total physical units that left the shelf (paid + free) — matches
  // how stock is actually deducted in create_sale. Revenue stays
  // paid-quantity-only (free = ₹0 billed).
  const byProduct = new Map<string, { qty: number; freeQty: number; revenue: number }>();
  const byCompany = new Map<string, { qty: number; freeQty: number; revenue: number }>();
  const byArea = new Map<string, { qty: number; freeQty: number; revenue: number }>();

  type ProfitDetailItem = {
    saleId: number;
    saleNumber: string;
    saleDate: string;
    medicineName: string;
    company: string;
    quantity: number;
    freeQuantity: number;
    revenue: number;
    cost: number;
    profit: number;
  };

  type PeriodProfitData = {
    period: string;
    revenue: number;
    cost: number;
    profit: number;
    items: ProfitDetailItem[];
  };

  const profitByDay = new Map<string, PeriodProfitData>();
  const profitByMonth = new Map<string, PeriodProfitData>();
  const profitByYear = new Map<string, PeriodProfitData>();
  let totalRevenue = 0;
  let totalCost = 0;

  for (const item of saleItemsBreakdown ?? []) {
    const { lineInclusive, lineTaxable } = computeLineGst(item, item.sales.sale_date);

    // Cost is charged for every unit that left the shelf — quantity AND
    // free_quantity — not just the paid quantity revenue is based on. A free
    // unit still cost the store money to stock; leaving it out of COGS here
    // would silently overstate margin every time staff give a free item.
    // medicine_batches.purchase_price is now always stored GST-exclusive
    // (see the 2026-09-10 normalize-purchase-price migration) — no division
    // needed here anymore. Batches created before that migration shipped
    // aren't backfilled (a deliberate call — see that migration's header),
    // so COGS on sales from an untouched pre-fix batch may still be
    // slightly off; this self-corrects as older batches are naturally
    // replaced by new purchases.
    const costTaxable = (item.quantity + item.free_quantity) * (item.batch_id !== null ? (batchCostById.get(item.batch_id) ?? 0) : 0);
    const profit = lineTaxable - costTaxable;

    const productName = item.medicines?.name ?? "Unknown";
    const companyName = item.medicines?.company ?? "Unspecified";
    const areaName = item.sales.customers?.area ?? "Unspecified";
    const saleNumber = item.sales.sale_number ?? "N/A";
    const saleDateStr = item.sales.sale_date;

    const detailItem: ProfitDetailItem = {
      saleId: item.sale_id,
      saleNumber,
      saleDate: saleDateStr,
      medicineName: productName,
      company: companyName,
      quantity: item.quantity,
      freeQuantity: item.free_quantity,
      revenue: lineInclusive,
      cost: costTaxable,
      profit: profit,
    };

    const totalUnits = item.quantity + item.free_quantity;

    const p = byProduct.get(productName) ?? { qty: 0, freeQty: 0, revenue: 0 };
    p.qty += totalUnits;
    p.freeQty += item.free_quantity;
    p.revenue += lineInclusive;
    byProduct.set(productName, p);

    const c = byCompany.get(companyName) ?? { qty: 0, freeQty: 0, revenue: 0 };
    c.qty += totalUnits;
    c.freeQty += item.free_quantity;
    c.revenue += lineInclusive;
    byCompany.set(companyName, c);

    const a = byArea.get(areaName) ?? { qty: 0, freeQty: 0, revenue: 0 };
    a.qty += totalUnits;
    a.freeQty += item.free_quantity;
    a.revenue += lineInclusive;
    byArea.set(areaName, a);

    const saleDate = new Date(saleDateStr);
    const dayKey = saleDate.toISOString().slice(0, 10);
    const monthKey = saleDate.toISOString().slice(0, 7);
    const yearKey = saleDate.toISOString().slice(0, 4);

    const updateMap = (map: Map<string, PeriodProfitData>, key: string) => {
      let entry = map.get(key);
      if (!entry) {
        entry = { period: key, revenue: 0, cost: 0, profit: 0, items: [] };
        map.set(key, entry);
      }
      entry.revenue += lineInclusive;
      entry.cost += costTaxable;
      entry.profit += profit;
      entry.items.push(detailItem);
    };

    updateMap(profitByDay, dayKey);
    updateMap(profitByMonth, monthKey);
    updateMap(profitByYear, yearKey);

    totalRevenue += lineTaxable;
    totalCost += costTaxable;
  }

  const toSortedRows = (map: Map<string, { qty: number; freeQty: number; revenue: number }>) =>
    Array.from(map.entries())
      .map(([name, v]) => ({ name, quantity: v.qty, freeQuantity: v.freeQty, revenue: v.revenue }))
      .sort((a, b) => b.revenue - a.revenue);

  const productBreakdown = toSortedRows(byProduct);
  const companyBreakdown = toSortedRows(byCompany);
  const areaBreakdown = toSortedRows(byArea);

  const toSortedProfit = (map: Map<string, PeriodProfitData>) =>
    Array.from(map.values()).sort((a, b) => (a.period < b.period ? 1 : -1));

  const totalExpenses = (expensesData || []).reduce((acc, curr) => acc + Number(curr.amount), 0);

  const grossProfitTotal = totalRevenue - totalCost;
  const netProfit = grossProfitTotal - totalExpenses;

  const grossProfit = {
    total: grossProfitTotal,
    daily: toSortedProfit(profitByDay),
    monthly: toSortedProfit(profitByMonth),
    yearly: toSortedProfit(profitByYear),
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title={t("tabGrossProfit")} description="Detailed gross & net profit analysis based on sales, COGS, and operating expenses" />

      <GrossProfitClient
        days={validDays}
        productBreakdown={productBreakdown}
        companyBreakdown={companyBreakdown}
        areaBreakdown={areaBreakdown}
        grossProfit={grossProfit}
        totalExpenses={totalExpenses}
        netProfit={netProfit}
        fromParam={fromParam}
        toParam={toParam}
      />
    </div>
  );
}
