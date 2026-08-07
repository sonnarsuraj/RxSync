import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage(props: {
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

  const startDateISO = startDate.toISOString();
  const endDateISO = endDate.toISOString();
  const startDateStr = startDateISO.slice(0, 10);
  const endDateStr = endDateISO.slice(0, 10);

  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const storeId = profile?.store_id;

  let lowStockQuery = supabase.from("v_low_stock").select("medicine_id, name, unit_label, reorder_level, total_quantity_on_hand").order("total_quantity_on_hand");
  let expiringQuery = supabase.from("v_expiring_batches").select("batch_id, medicine_name, batch_no, expiry_date, quantity_on_hand, days_to_expiry").lte("days_to_expiry", 90).order("days_to_expiry");
  let recentSalesQuery = supabase.from("sales").select("id, sale_number, sale_date, total, payment_mode, customers(name)").eq("status", "completed").gte("sale_date", startDateISO).lte("sale_date", endDateISO).order("sale_date", { ascending: false });
  let saleItemsBreakdownQuery = supabase.from("sale_items").select("quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, customers(area)), medicines(name, company), medicine_batches(purchase_price)").eq("sales.status", "completed").gte("sales.sale_date", startDateISO).lte("sales.sale_date", endDateISO);
  let purchasesInRangeQuery = supabase.from("purchases").select("total, purchase_date, suppliers(name)").gte("purchase_date", startDateStr).lte("purchase_date", endDateStr);
  let saleReturnsQuery = supabase.from("sale_returns").select("id, return_number, return_date, total_refund, reason, sales(id, sale_number)").gte("return_date", startDateISO).lte("return_date", endDateISO).order("return_date", { ascending: false });
  let purchaseReturnsQuery = supabase.from("purchase_returns").select("id, return_number, return_date, total_credit, reason, purchases(id, invoice_number)").gte("return_date", startDateISO).lte("return_date", endDateISO).order("return_date", { ascending: false });
  // company is pulled alongside name (unused by the Stock Issue tab display,
  // but needed by the Stock Statement tab's company-wise grouping below) so
  // this doesn't need a second, near-duplicate query.
  let stockAdjustmentsQuery = supabase.from("stock_adjustments").select("id, quantity_delta, reason, note, created_at, medicines(name, company)").gte("created_at", startDateISO).lte("created_at", endDateISO).order("created_at", { ascending: false });
  // Stock Statement tab: current stock (all batches, not just this period) is
  // the anchor "closing" figure; opening stock is reconstructed by reversing
  // every movement type below back out of it. company is pulled alongside
  // name on each so the tab can be grouped either way without a second round
  // of queries.
  let currentStockQuery = supabase.from("medicine_batches").select("quantity_on_hand, purchase_price, medicines(name, company)");
  let purchasedInRangeQuery = supabase.from("purchase_items").select("quantity, medicines(name, company), purchases!inner(purchase_date, store_id)").gte("purchases.purchase_date", startDateStr).lte("purchases.purchase_date", endDateStr);
  let saleReturnItemsQuery = supabase.from("sale_return_items").select("quantity, medicines(name, company), sale_returns!inner(return_date, store_id)").gte("sale_returns.return_date", startDateISO).lte("sale_returns.return_date", endDateISO);
  let purchaseReturnItemsQuery = supabase.from("purchase_return_items").select("quantity, medicines(name, company), purchase_returns!inner(return_date, store_id)").gte("purchase_returns.return_date", startDateISO).lte("purchase_returns.return_date", endDateISO);

  if (storeId) {
    lowStockQuery = lowStockQuery.eq("store_id", storeId);
    expiringQuery = expiringQuery.eq("store_id", storeId);
    recentSalesQuery = recentSalesQuery.eq("store_id", storeId);
    saleItemsBreakdownQuery = saleItemsBreakdownQuery.eq("sales.store_id", storeId);
    purchasesInRangeQuery = purchasesInRangeQuery.eq("store_id", storeId);
    saleReturnsQuery = saleReturnsQuery.eq("store_id", storeId);
    purchaseReturnsQuery = purchaseReturnsQuery.eq("store_id", storeId);
    stockAdjustmentsQuery = stockAdjustmentsQuery.eq("store_id", storeId);
    currentStockQuery = currentStockQuery.eq("store_id", storeId);
    purchasedInRangeQuery = purchasedInRangeQuery.eq("purchases.store_id", storeId);
    saleReturnItemsQuery = saleReturnItemsQuery.eq("sale_returns.store_id", storeId);
    purchaseReturnItemsQuery = purchaseReturnItemsQuery.eq("purchase_returns.store_id", storeId);
  }

  const [
    { data: lowStock },
    { data: expiring },
    { data: recentSales },
    { data: saleItemsBreakdown },
    { data: purchasesInRange },
    { data: saleReturns },
    { data: purchaseReturns },
    { data: stockAdjustments },
    { data: currentStock },
    { data: purchasedInRange },
    { data: saleReturnItems },
    { data: purchaseReturnItems },
  ] = await Promise.all([
    lowStockQuery,
    expiringQuery,
    recentSalesQuery.returns<
      {
        id: number;
        sale_number: string;
        sale_date: string;
        total: number;
        payment_mode: string;
        customers: { name: string } | null;
      }[]
    >(),
    saleItemsBreakdownQuery.returns<
      {
        quantity: number;
        free_quantity: number;
        unit_price: number;
        discount_percent: number;
        gst_percent: number;
        sales: { sale_date: string; status: string; customers: { area: string | null } | null };
        medicines: { name: string; company: string | null } | null;
        medicine_batches: { purchase_price: number } | null;
      }[]
    >(),
    purchasesInRangeQuery.returns<{ total: number; purchase_date: string; suppliers: { name: string } | null }[]>(),
    saleReturnsQuery.returns<
      { id: number; return_number: string; return_date: string; total_refund: number; reason: string | null; sales: { id: number; sale_number: string } | null }[]
    >(),
    purchaseReturnsQuery.returns<
      { id: number; return_number: string; return_date: string; total_credit: number; reason: string | null; purchases: { id: number; invoice_number: string | null } | null }[]
    >(),
    stockAdjustmentsQuery.returns<
      { id: number; quantity_delta: number; reason: string; note: string | null; created_at: string; medicines: { name: string; company: string | null } | null }[]
    >(),
    currentStockQuery.returns<{ quantity_on_hand: number; purchase_price: number; medicines: { name: string; company: string | null } | null }[]>(),
    purchasedInRangeQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
    saleReturnItemsQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
    purchaseReturnItemsQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
  ]);

  // Last-purchased supplier per low-stock medicine, so the Low Stock tab can
  // offer a one-click "Reorder from X" action instead of just a bare alert.
  const lowStockMedicineIds = (lowStock ?? []).map((row) => row.medicine_id);
  const lastSupplierByMedicine = new Map<number, { supplierId: number; supplierName: string }>();
  if (lowStockMedicineIds.length > 0) {
    let recentPurchaseItemsQuery = supabase
      .from("purchase_items")
      .select("medicine_id, purchases!inner(purchase_date, supplier_id, suppliers(name))")
      .in("medicine_id", lowStockMedicineIds);

    if (storeId) {
      recentPurchaseItemsQuery = recentPurchaseItemsQuery.eq("purchases.store_id", storeId);
    }

    const { data: recentPurchaseItems } = await recentPurchaseItemsQuery
      .returns<
        { medicine_id: number; purchases: { purchase_date: string; supplier_id: number; suppliers: { name: string } | null } }[]
      >();
    // Reduce to the most recent purchase per medicine in JS rather than
    // relying on DB-level ordering across an embedded/joined table.
    const latestDateByMedicine = new Map<number, string>();
    for (const row of recentPurchaseItems ?? []) {
      const existingDate = latestDateByMedicine.get(row.medicine_id);
      if (!existingDate || row.purchases.purchase_date > existingDate) {
        latestDateByMedicine.set(row.medicine_id, row.purchases.purchase_date);
        lastSupplierByMedicine.set(row.medicine_id, {
          supplierId: row.purchases.supplier_id,
          supplierName: row.purchases.suppliers?.name ?? "Unknown",
        });
      }
    }
  }
  const lowStockWithSupplier = (lowStock ?? []).map((row) => ({
    ...row,
    lastSupplierId: lastSupplierByMedicine.get(row.medicine_id)?.supplierId ?? null,
    lastSupplierName: lastSupplierByMedicine.get(row.medicine_id)?.supplierName ?? null,
  }));

  type DailyMetric = {
    date: string;
    label: string;
    total: number;
    orderCount: number;
    cashTotal: number;
    upiTotal: number;
    cardTotal: number;
    creditTotal: number;
  };

  const salesByDayMap = new Map<string, DailyMetric>();
  for (let index = 0; index < validDays; index += 1) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + index);
    const dateStr = date.toDateString();
    salesByDayMap.set(dateStr, {
      date: dateStr,
      label: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      total: 0,
      orderCount: 0,
      cashTotal: 0,
      upiTotal: 0,
      cardTotal: 0,
      creditTotal: 0,
    });
  }

  let totalSales = 0;
  let totalOrders = 0;

  for (const sale of recentSales ?? []) {
    const key = new Date(sale.sale_date).toDateString();
    const amount = Number(sale.total);
    totalSales += amount;
    totalOrders += 1;

    let metric = salesByDayMap.get(key);
    if (!metric) {
      metric = {
        date: key,
        label: new Date(sale.sale_date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        total: 0,
        orderCount: 0,
        cashTotal: 0,
        upiTotal: 0,
        cardTotal: 0,
        creditTotal: 0,
      };
      salesByDayMap.set(key, metric);
    }

    metric.total += amount;
    metric.orderCount += 1;
    if (sale.payment_mode === "cash") metric.cashTotal += amount;
    else if (sale.payment_mode === "upi") metric.upiTotal += amount;
    else if (sale.payment_mode === "card") metric.cardTotal += amount;
    else if (sale.payment_mode === "credit") metric.creditTotal += amount;
  }

  const salesData = Array.from(salesByDayMap.values());

  const invoices = (recentSales ?? []).map((sale) => ({
    id: sale.id,
    sale_number: sale.sale_number,
    sale_date: sale.sale_date,
    total: sale.total,
    payment_mode: sale.payment_mode,
    customer_name: sale.customers ? sale.customers.name : null,
  }));

  // Product / Company / Area breakdown + Gross Profit, all derived from the
  // same sale_items pull above.
  // qty is total physical units that left the shelf (paid + free) — matches
  // how stock is actually deducted in create_sale. freeQty tracks how many
  // of those were given free, so displays can show the split rather than a
  // single opaque number. Revenue stays paid-quantity-only (free = ₹0 billed).
  const byProduct = new Map<string, { qty: number; freeQty: number; revenue: number }>();
  const byCompany = new Map<string, { qty: number; freeQty: number; revenue: number }>();
  const byArea = new Map<string, { qty: number; freeQty: number; revenue: number }>();
  const profitByDay = new Map<string, number>();
  const profitByMonth = new Map<string, number>();
  const profitByYear = new Map<string, number>();
  let totalRevenue = 0;
  let totalCost = 0;

  // Sales before 2026-07-16 were created by the pre-reverse-calc create_sale,
  // which treated unit_price as EXCLUSIVE of GST (tax added on top) — see
  // brain.md. Using the post-16-July "unit_price is inclusive" formula on
  // those rows would understate revenue/profit, so branch on sale_date.
  const PRICING_FORMULA_CUTOVER = new Date("2026-07-16T00:00:00Z");

  const companyDetailMap = new Map<string, { totalQty: number; totalFreeQty: number; totalRev: number; products: Map<string, { qty: number; freeQty: number; rev: number }> }>();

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
    // Cost covers every unit that left the shelf (paid + free) — a free unit
    // still cost the store money, matching the same fix in gross-profit/page.tsx.
    const cost = (item.quantity + item.free_quantity) * (item.medicine_batches?.purchase_price ?? 0);
    const costTaxable = cost / (1 + item.gst_percent / 100);
    const profit = lineTaxable - costTaxable;

    const productName = item.medicines?.name ?? "Unknown";
    const companyName = item.medicines?.company ?? "Unspecified";
    const areaName = item.sales.customers?.area ?? "Unspecified";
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

    let cEntry = companyDetailMap.get(companyName);
    if (!cEntry) {
      cEntry = { totalQty: 0, totalFreeQty: 0, totalRev: 0, products: new Map() };
      companyDetailMap.set(companyName, cEntry);
    }
    cEntry.totalQty += totalUnits;
    cEntry.totalFreeQty += item.free_quantity;
    cEntry.totalRev += lineInclusive;

    let pEntry = cEntry.products.get(productName);
    if (!pEntry) {
      pEntry = { qty: 0, freeQty: 0, rev: 0 };
      cEntry.products.set(productName, pEntry);
    }
    pEntry.qty += totalUnits;
    pEntry.freeQty += item.free_quantity;
    pEntry.rev += lineInclusive;

    const saleDate = new Date(item.sales.sale_date);
    const dayKey = saleDate.toISOString().slice(0, 10);
    const monthKey = saleDate.toISOString().slice(0, 7);
    const yearKey = saleDate.toISOString().slice(0, 4);
    profitByDay.set(dayKey, (profitByDay.get(dayKey) ?? 0) + profit);
    profitByMonth.set(monthKey, (profitByMonth.get(monthKey) ?? 0) + profit);
    profitByYear.set(yearKey, (profitByYear.get(yearKey) ?? 0) + profit);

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

  const companyDetails = Array.from(companyDetailMap.entries())
    .map(([company, data]) => ({
      company,
      totalQuantity: data.totalQty,
      totalFreeQuantity: data.totalFreeQty,
      totalRevenue: data.totalRev,
      products: Array.from(data.products.entries())
        .map(([name, p]) => ({ name, quantity: p.qty, freeQuantity: p.freeQty, revenue: p.rev }))
        .sort((a, b) => b.revenue - a.revenue),
    }))
    .sort((a, b) => b.totalRevenue - a.totalRevenue);

  // Stockist-wise purchase totals.
  const bySupplier = new Map<string, { count: number; total: number }>();
  for (const purchase of purchasesInRange ?? []) {
    const name = purchase.suppliers?.name ?? "Unknown";
    const s = bySupplier.get(name) ?? { count: 0, total: 0 };
    s.count += 1;
    s.total += Number(purchase.total);
    bySupplier.set(name, s);
  }
  const stockistBreakdown = Array.from(bySupplier.entries())
    .map(([name, v]) => ({ name, count: v.count, total: v.total }))
    .sort((a, b) => b.total - a.total);

  const creditNotes = {
    saleReturns: (saleReturns ?? []).map((r) => ({
      id: r.id,
      returnNumber: r.return_number,
      returnDate: r.return_date,
      amount: r.total_refund,
      reason: r.reason,
      reference: r.sales?.sale_number ?? "—",
      targetId: r.sales?.id ?? null,
    })),
    purchaseReturns: (purchaseReturns ?? []).map((r) => ({
      id: r.id,
      returnNumber: r.return_number,
      returnDate: r.return_date,
      amount: r.total_credit,
      reason: r.reason,
      reference: r.purchases?.invoice_number ?? "—",
      targetId: r.purchases?.id ?? null,
    })),
  };

  const stockIssues = (stockAdjustments ?? []).map((row) => ({
    id: row.id,
    medicineName: row.medicines?.name ?? "Unknown",
    quantityDelta: row.quantity_delta,
    reason: row.reason,
    note: row.note,
    createdAt: row.created_at,
  }));

  // Stock Statement: opening stock isn't stored anywhere (only the live
  // current quantity is), so it's reconstructed by taking current stock and
  // reversing every movement type that happened during the selected period.
  // current = opening + purchased + adjustmentsNet + saleReturns - sold - purchaseReturns
  // => opening = current - purchased - adjustmentsNet - saleReturns + sold + purchaseReturns
  //
  // Built twice — once keyed by medicine name, once by company — sharing the
  // same row-construction logic below, so "by medicine" and "by company"
  // views can never silently disagree about the underlying movement data.
  type MedicineRef = { name: string; company: string | null } | null;
  const sumByKey = <T extends { medicines: MedicineRef }>(
    rows: T[],
    keyFn: (m: { name: string; company: string | null }) => string,
    valueFn: (row: T) => number,
  ) => {
    const map = new Map<string, number>();
    for (const row of rows) {
      if (!row.medicines) continue;
      const key = keyFn(row.medicines);
      map.set(key, (map.get(key) ?? 0) + valueFn(row));
    }
    return map;
  };

  const buildStockStatement = (
    keyFn: (m: { name: string; company: string | null }) => string,
    soldMap: Map<string, { qty: number; freeQty: number; revenue: number }>,
  ) => {
    const currentQty = sumByKey(currentStock ?? [], keyFn, (r) => r.quantity_on_hand);
    const currentValue = sumByKey(currentStock ?? [], keyFn, (r) => r.quantity_on_hand * r.purchase_price);
    const purchasedQty = sumByKey(purchasedInRange ?? [], keyFn, (r) => r.quantity);
    const saleReturnQty = sumByKey(saleReturnItems ?? [], keyFn, (r) => r.quantity);
    const purchaseReturnQty = sumByKey(purchaseReturnItems ?? [], keyFn, (r) => r.quantity);
    const adjustmentNet = sumByKey(stockAdjustments ?? [], keyFn, (r) => r.quantity_delta);

    const allKeys = new Set<string>([
      ...currentQty.keys(), ...purchasedQty.keys(), ...soldMap.keys(),
      ...saleReturnQty.keys(), ...purchaseReturnQty.keys(), ...adjustmentNet.keys(),
    ]);

    return Array.from(allKeys).map((name) => {
      const closingQty = currentQty.get(name) ?? 0;
      const purchasedQtyVal = purchasedQty.get(name) ?? 0;
      const soldQty = soldMap.get(name)?.qty ?? 0; // paid + free units that left the shelf
      const soldFreeQty = soldMap.get(name)?.freeQty ?? 0;
      const soldValue = soldMap.get(name)?.revenue ?? 0; // paid-only, free = ₹0 billed
      const saleReturnQtyVal = saleReturnQty.get(name) ?? 0;
      const purchaseReturnQtyVal = purchaseReturnQty.get(name) ?? 0;
      const adjustmentNetVal = adjustmentNet.get(name) ?? 0;
      // Reconstructed, not stored — can come out negative for stock whose
      // real history predates what the store's movement records cover (e.g.
      // stock that existed before this store started using RxSync). Physical
      // stock can't be negative, so floor it at 0 for display rather than
      // show a number that would look like a bug to the store owner.
      const openingQty = Math.max(0, closingQty - purchasedQtyVal - adjustmentNetVal - saleReturnQtyVal + soldQty + purchaseReturnQtyVal);
      const closingValue = currentValue.get(name) ?? 0;

      return { name, openingQty, purchasedQty: purchasedQtyVal, soldQty, soldFreeQty, closingQty, soldValue, closingValue };
    });
  };

  const stockStatement = buildStockStatement((m) => m.name, byProduct)
    // Skip medicines with zero activity and zero stock on both ends — no
    // point listing every untouched catalog item on every report.
    .filter((row) => row.openingQty !== 0 || row.purchasedQty !== 0 || row.soldQty !== 0 || row.closingQty !== 0)
    .sort((a, b) => b.soldValue - a.soldValue);

  const stockStatementByCompany = buildStockStatement((m) => m.company ?? "Unspecified", byCompany)
    .filter((row) => row.openingQty !== 0 || row.purchasedQty !== 0 || row.soldQty !== 0 || row.closingQty !== 0)
    .sort((a, b) => b.soldValue - a.soldValue);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title={t("title")} description={t("subtitle")} />

      <ReportsClient
        days={validDays}
        salesData={salesData}
        totalSales={totalSales}
        totalOrders={totalOrders}
        lowStock={lowStockWithSupplier}
        expiring={expiring ?? []}
        invoices={invoices}
        productBreakdown={productBreakdown}
        companyBreakdown={companyBreakdown}
        areaBreakdown={areaBreakdown}
        stockistBreakdown={stockistBreakdown}
        creditNotes={creditNotes}
        stockIssues={stockIssues}
        stockStatement={stockStatement}
        stockStatementByCompany={stockStatementByCompany}
        companyDetails={companyDetails}
        fromParam={fromParam}
        toParam={toParam}
      />
    </div>
  );
}
