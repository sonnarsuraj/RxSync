import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 7;
  const validDays = isNaN(days) || days <= 0 ? 7 : days;

  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (validDays - 1));
  startDate.setHours(0, 0, 0, 0);
  const startDateStr = startDate.toISOString().slice(0, 10);

  const [
    { data: lowStock },
    { data: expiring },
    { data: recentSales },
    { data: saleItemsBreakdown },
    { data: purchasesInRange },
    { data: outstandingCustomers },
    { data: outstandingSuppliers },
    { data: customerLedger },
    { data: supplierLedger },
    { data: saleReturns },
    { data: purchaseReturns },
    { data: stockAdjustments },
  ] = await Promise.all([
    supabase
      .from("v_low_stock")
      .select("medicine_id, name, unit_label, reorder_level, total_quantity_on_hand")
      .order("total_quantity_on_hand"),
    supabase
      .from("v_expiring_batches")
      .select("batch_id, medicine_name, batch_no, expiry_date, quantity_on_hand, days_to_expiry")
      .lte("days_to_expiry", 90)
      .order("days_to_expiry"),
    supabase
      .from("sales")
      .select("id, sale_number, sale_date, total, payment_mode, customers(name)")
      .eq("status", "completed")
      .gte("sale_date", startDate.toISOString())
      .order("sale_date", { ascending: false }),
    // Product/Company/Area breakdown + Gross Profit basis, one query.
    supabase
      .from("sale_items")
      .select(
        "quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, customers(area)), medicines(name, company), medicine_batches(purchase_price)",
      )
      .eq("sales.status", "completed")
      .gte("sales.sale_date", startDate.toISOString())
      .returns<
        {
          quantity: number;
          unit_price: number;
          discount_percent: number;
          gst_percent: number;
          sales: { sale_date: string; status: string; customers: { area: string | null } | null };
          medicines: { name: string; company: string | null } | null;
          medicine_batches: { purchase_price: number } | null;
        }[]
      >(),
    supabase
      .from("purchases")
      .select("total, purchase_date, suppliers(name)")
      .gte("purchase_date", startDateStr)
      .returns<{ total: number; purchase_date: string; suppliers: { name: string } | null }[]>(),
    supabase
      .from("customers")
      .select("id, name, credit_balance")
      .gt("credit_balance", 0)
      .order("credit_balance", { ascending: false }),
    supabase
      .from("suppliers")
      .select("id, name, payable_balance")
      .gt("payable_balance", 0)
      .order("payable_balance", { ascending: false }),
    supabase
      .from("customer_credit_transactions")
      .select("id, type, amount, note, created_at, customers(name)")
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: false })
      .returns<
        { id: number; type: string; amount: number; note: string | null; created_at: string; customers: { name: string } | null }[]
      >(),
    supabase
      .from("supplier_payable_transactions")
      .select("id, type, amount, note, created_at, suppliers(name)")
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: false })
      .returns<
        { id: number; type: string; amount: number; note: string | null; created_at: string; suppliers: { name: string } | null }[]
      >(),
    supabase
      .from("sale_returns")
      .select("id, return_number, return_date, total_refund, reason, sales(sale_number)")
      .gte("return_date", startDate.toISOString())
      .order("return_date", { ascending: false })
      .returns<
        { id: number; return_number: string; return_date: string; total_refund: number; reason: string | null; sales: { sale_number: string } | null }[]
      >(),
    supabase
      .from("purchase_returns")
      .select("id, return_number, return_date, total_credit, reason, purchases(invoice_number)")
      .gte("return_date", startDate.toISOString())
      .order("return_date", { ascending: false })
      .returns<
        { id: number; return_number: string; return_date: string; total_credit: number; reason: string | null; purchases: { invoice_number: string | null } | null }[]
      >(),
    supabase
      .from("stock_adjustments")
      .select("id, quantity_delta, reason, note, created_at, medicines(name)")
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: false })
      .returns<
        { id: number; quantity_delta: number; reason: string; note: string | null; created_at: string; medicines: { name: string } | null }[]
      >(),
  ]);

  // Last-purchased supplier per low-stock medicine, so the Low Stock tab can
  // offer a one-click "Reorder from X" action instead of just a bare alert.
  const lowStockMedicineIds = (lowStock ?? []).map((row) => row.medicine_id);
  const lastSupplierByMedicine = new Map<number, { supplierId: number; supplierName: string }>();
  if (lowStockMedicineIds.length > 0) {
    const { data: recentPurchaseItems } = await supabase
      .from("purchase_items")
      .select("medicine_id, purchases!inner(purchase_date, supplier_id, suppliers(name))")
      .in("medicine_id", lowStockMedicineIds)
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

  const salesByDay = new Map<string, number>();
  for (let index = 0; index < validDays; index += 1) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + index);
    salesByDay.set(date.toDateString(), 0);
  }

  let totalSales = 0;
  let totalOrders = 0;

  for (const sale of recentSales ?? []) {
    const key = new Date(sale.sale_date).toDateString();
    const amount = Number(sale.total);
    salesByDay.set(key, (salesByDay.get(key) ?? 0) + amount);
    totalSales += amount;
    totalOrders += 1;
  }

  const salesData = Array.from(salesByDay.entries()).map(([date, total]) => ({
    date,
    label: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    total,
  }));

  const invoices = (recentSales ?? []).map((sale) => ({
    id: sale.id,
    sale_number: sale.sale_number,
    sale_date: sale.sale_date,
    total: sale.total,
    payment_mode: sale.payment_mode,
    customer_name: sale.customers ? (sale.customers as any).name : null,
  }));

  // Product / Company / Area breakdown + Gross Profit, all derived from the
  // same sale_items pull above.
  const byProduct = new Map<string, { qty: number; revenue: number }>();
  const byCompany = new Map<string, { qty: number; revenue: number }>();
  const byArea = new Map<string, { qty: number; revenue: number }>();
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
    const cost = item.quantity * (item.medicine_batches?.purchase_price ?? 0);
    const profit = lineTaxable - cost;

    const productName = item.medicines?.name ?? "Unknown";
    const companyName = item.medicines?.company ?? "Unspecified";
    const areaName = item.sales.customers?.area ?? "Unspecified";

    const p = byProduct.get(productName) ?? { qty: 0, revenue: 0 };
    p.qty += item.quantity;
    p.revenue += lineInclusive;
    byProduct.set(productName, p);

    const c = byCompany.get(companyName) ?? { qty: 0, revenue: 0 };
    c.qty += item.quantity;
    c.revenue += lineInclusive;
    byCompany.set(companyName, c);

    const a = byArea.get(areaName) ?? { qty: 0, revenue: 0 };
    a.qty += item.quantity;
    a.revenue += lineInclusive;
    byArea.set(areaName, a);

    const saleDate = new Date(item.sales.sale_date);
    const dayKey = saleDate.toISOString().slice(0, 10);
    const monthKey = saleDate.toISOString().slice(0, 7);
    const yearKey = saleDate.toISOString().slice(0, 4);
    profitByDay.set(dayKey, (profitByDay.get(dayKey) ?? 0) + profit);
    profitByMonth.set(monthKey, (profitByMonth.get(monthKey) ?? 0) + profit);
    profitByYear.set(yearKey, (profitByYear.get(yearKey) ?? 0) + profit);

    totalRevenue += lineTaxable;
    totalCost += cost;
  }

  const toSortedRows = (map: Map<string, { qty: number; revenue: number }>) =>
    Array.from(map.entries())
      .map(([name, v]) => ({ name, quantity: v.qty, revenue: v.revenue }))
      .sort((a, b) => b.revenue - a.revenue);

  const productBreakdown = toSortedRows(byProduct);
  const companyBreakdown = toSortedRows(byCompany);
  const areaBreakdown = toSortedRows(byArea);

  const toSortedProfit = (map: Map<string, number>) =>
    Array.from(map.entries())
      .map(([period, profit]) => ({ period, profit }))
      .sort((a, b) => (a.period < b.period ? -1 : 1));

  const grossProfit = {
    total: totalRevenue - totalCost,
    daily: toSortedProfit(profitByDay),
    monthly: toSortedProfit(profitByMonth),
    yearly: toSortedProfit(profitByYear),
  };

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

  const partyLedger = (customerLedger ?? []).map((row) => ({
    id: row.id,
    partyName: row.customers?.name ?? "Unknown",
    type: row.type,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  }));
  const stockistLedger = (supplierLedger ?? []).map((row) => ({
    id: row.id,
    partyName: row.suppliers?.name ?? "Unknown",
    type: row.type,
    amount: row.amount,
    note: row.note,
    createdAt: row.created_at,
  }));

  const partyPayments = partyLedger.filter((row) => row.type === "payment");
  const stockistPayments = stockistLedger.filter((row) => row.type === "payment");

  const creditNotes = {
    saleReturns: (saleReturns ?? []).map((r) => ({
      id: r.id,
      returnNumber: r.return_number,
      returnDate: r.return_date,
      amount: r.total_refund,
      reason: r.reason,
      reference: r.sales?.sale_number ?? "—",
    })),
    purchaseReturns: (purchaseReturns ?? []).map((r) => ({
      id: r.id,
      returnNumber: r.return_number,
      returnDate: r.return_date,
      amount: r.total_credit,
      reason: r.reason,
      reference: r.purchases?.invoice_number ?? "—",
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
        grossProfit={grossProfit}
        outstandingCustomers={outstandingCustomers ?? []}
        outstandingSuppliers={outstandingSuppliers ?? []}
        partyLedger={partyLedger}
        stockistLedger={stockistLedger}
        partyPayments={partyPayments}
        stockistPayments={stockistPayments}
        creditNotes={creditNotes}
        stockIssues={stockIssues}
      />
    </div>
  );
}
