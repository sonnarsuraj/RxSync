import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { GrossProfitClient } from "./client";

export default async function GrossProfitPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;

  let startDate: Date;
  let endDate: Date;
  let validDays = 7;

  if (fromParam && toParam) {
    startDate = new Date(`${fromParam}T00:00:00.000Z`);
    endDate = new Date(`${toParam}T23:59:59.999Z`);
    const diffMs = endDate.getTime() - startDate.getTime();
    validDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  } else {
    const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 7;
    validDays = isNaN(days) || days <= 0 ? 7 : days;
    endDate = new Date();
    startDate = new Date();
    startDate.setDate(startDate.getDate() - (validDays - 1));
    startDate.setHours(0, 0, 0, 0);
  }

  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let query = supabase
    .from("sale_items")
    .select(
      "sale_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_number, sale_date, status, customers(area)), medicines(name, company), medicine_batches(purchase_price)",
    )
    .eq("sales.status", "completed")
    .gte("sales.sale_date", startDate.toISOString())
    .lte("sales.sale_date", endDate.toISOString());

  if (profile?.store_id) {
    query = query.eq("sales.store_id", profile.store_id);
  }

  const { data: saleItemsBreakdown } = await query
    .returns<
      {
        sale_id: number;
        quantity: number;
        free_quantity: number;
        unit_price: number;
        discount_percent: number;
        gst_percent: number;
        sales: { sale_number: string | null; sale_date: string; status: string; customers: { area: string | null } | null };
        medicines: { name: string; company: string | null } | null;
        medicine_batches: { purchase_price: number } | null;
      }[]
    >();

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

  const PRICING_FORMULA_CUTOVER = new Date("2026-07-16T00:00:00Z");

  for (const item of saleItemsBreakdown ?? []) {
    const isOldEra = new Date(item.sales.sale_date) < PRICING_FORMULA_CUTOVER;
    let lineInclusive: number;
    let lineTaxable: number;
    if (isOldEra) {
      lineTaxable = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
      lineInclusive = lineTaxable * (1 + item.gst_percent / 100);
    } else {
      lineInclusive = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
      lineTaxable = lineInclusive / (1 + item.gst_percent / 100);
    }

    // Cost is charged for every unit that left the shelf — quantity AND
    // free_quantity — not just the paid quantity revenue is based on. A free
    // unit still cost the store money to stock; leaving it out of COGS here
    // would silently overstate margin every time staff give a free item.
    const cost = (item.quantity + item.free_quantity) * (item.medicine_batches?.purchase_price ?? 0);
    const costTaxable = cost / (1 + item.gst_percent / 100);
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

  let expensesQuery = supabase
    .from("expenses")
    .select("amount")
    .gte("expense_date", startDate.toISOString())
    .lte("expense_date", endDate.toISOString());

  if (profile?.store_id) {
    expensesQuery = expensesQuery.eq("store_id", profile.store_id);
  }

  const { data: expensesData } = await expensesQuery.returns<{ amount: number }[]>();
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
