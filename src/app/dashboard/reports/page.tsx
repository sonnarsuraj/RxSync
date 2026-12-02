import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost, canEditInventory } from "@/lib/auth/get-profile";
import { computeLineGst } from "@/lib/gst-calculations";
import { resolveDateRange } from "@/lib/utils";
import { paymentModeLabel, splitBucket } from "@/lib/payment-split";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const fromParam = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const toParam = typeof searchParams.to === "string" ? searchParams.to : undefined;
  const { startDate, endDate, validDays } = resolveDateRange(searchParams, 7);

  const startDateISO = startDate.toISOString();
  const endDateISO = endDate.toISOString();
  const startDateStr = startDateISO.slice(0, 10);
  const endDateStr = endDateISO.slice(0, 10);

  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const storeId = profile?.store_id;

  let lowStockQuery = supabase.from("v_low_stock").select("medicine_id, name, unit_label, reorder_level, total_quantity_on_hand").order("total_quantity_on_hand");
  let expiringQuery = supabase.from("v_expiring_batches").select("batch_id, medicine_id, medicine_name, batch_no, expiry_date, quantity_on_hand, days_to_expiry").lte("days_to_expiry", 90).order("days_to_expiry");
  let recentSalesQuery = supabase.from("sales").select("id, sale_number, sale_date, total, payment_mode, cash_portion, customers(name, phone)").eq("status", "completed").gte("sale_date", startDateISO).lte("sale_date", endDateISO).order("sale_date", { ascending: false });
  // batch_id only, not an embedded medicine_batches(purchase_price) — that
  // column is masked to non-cost-visible roles via v_medicine_batches (RX-006
  // fix), and PostgREST embeds only resolve through real FK relationships on
  // tables, not views. purchase_price is fetched separately below and merged
  // in JS by batch_id instead.
  let saleItemsBreakdownQuery = supabase.from("sale_items").select("batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, customers(area)), medicines(name, company)").eq("sales.status", "completed").gte("sales.sale_date", startDateISO).lte("sales.sale_date", endDateISO);
  let purchasesInRangeQuery = supabase.from("purchases").select("total, purchase_date, suppliers(name)").gte("purchase_date", startDateStr).lte("purchase_date", endDateStr);
  let saleReturnsQuery = supabase.from("sale_returns").select("id, return_number, return_date, total_refund, reason, sales(id, sale_number)").gte("return_date", startDateISO).lte("return_date", endDateISO).order("return_date", { ascending: false });
  let purchaseReturnsQuery = supabase.from("purchase_returns").select("id, return_number, return_date, total_credit, reason, purchases(id, invoice_number)").gte("return_date", startDateISO).lte("return_date", endDateISO).order("return_date", { ascending: false });
  // company is pulled alongside name (unused by the Stock Issue tab display,
  // but needed by the Stock Statement tab's company-wise grouping below) so
  // this doesn't need a second, near-duplicate query.
  let stockAdjustmentsQuery = supabase.from("stock_adjustments").select("id, quantity_delta, reason, note, created_at, reversal_of, medicines(name, company)").gte("created_at", startDateISO).lte("created_at", endDateISO).order("created_at", { ascending: false });
  // Stock Statement tab: current stock (all batches, not just this period) is
  // the anchor "closing" figure; opening stock is reconstructed by reversing
  // every movement type below back out of it. company is pulled alongside
  // name on each so the tab can be grouped either way without a second round
  // of queries.
  // v_medicine_batches, not the base table directly — masks purchase_price
  // to non-cost-visible roles (RX-006 fix, see the 2026-09-22 migration).
  let currentStockQuery = supabase.from("v_medicine_batches").select("quantity_on_hand, purchase_price, medicines(name, company)");
  let purchasedInRangeQuery = supabase.from("purchase_items").select("quantity, free_quantity, medicines(name, company), purchases!inner(purchase_date, store_id)").gte("purchases.purchase_date", startDateStr).lte("purchases.purchase_date", endDateStr);
  let saleReturnItemsQuery = supabase.from("sale_return_items").select("quantity, medicines(name, company), sale_returns!inner(return_date, store_id)").gte("sale_returns.return_date", startDateISO).lte("sale_returns.return_date", endDateISO);
  let purchaseReturnItemsQuery = supabase.from("purchase_return_items").select("quantity, medicines(name, company), purchase_returns!inner(return_date, store_id)").gte("purchase_returns.return_date", startDateISO).lte("purchase_returns.return_date", endDateISO);
  let scheduleHQuery = supabase
    .from("sale_items")
    .select(
      "id, quantity, free_quantity, unit_price, medicines!inner(id, name, generic_name, company, prescription_required), medicine_batches!inner(batch_no, expiry_date), sales!inner(id, sale_number, sale_date, prescription_note, prescription_image_path, status, store_id, customers(name, phone, address))",
    )
    .eq("sales.status", "completed")
    .gte("sales.sale_date", startDateISO)
    .lte("sales.sale_date", endDateISO);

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
    scheduleHQuery = scheduleHQuery.eq("sales.store_id", storeId);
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
    { data: scheduleHRaw },
    { data: storeInfo },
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
        cash_portion: number | null;
        customers: { name: string; phone: string | null } | null;
      }[]
    >(),
    saleItemsBreakdownQuery.returns<
      {
        batch_id: number | null;
        quantity: number;
        free_quantity: number;
        unit_price: number;
        discount_percent: number;
        gst_percent: number;
        sales: { sale_date: string; status: string; customers: { area: string | null } | null };
        medicines: { name: string; company: string | null } | null;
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
      { id: number; quantity_delta: number; reason: string; note: string | null; created_at: string; reversal_of: number | null; medicines: { name: string; company: string | null } | null }[]
    >(),
    currentStockQuery.returns<{ quantity_on_hand: number; purchase_price: number; medicines: { name: string; company: string | null } | null }[]>(),
    purchasedInRangeQuery.returns<{ quantity: number; free_quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
    saleReturnItemsQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
    purchaseReturnItemsQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
    scheduleHQuery.returns<
      {
        id: number;
        quantity: number;
        free_quantity: number;
        unit_price: number;
        medicines: { id: number; name: string; generic_name: string | null; company: string | null; prescription_required: boolean } | null;
        medicine_batches: { batch_no: string; expiry_date: string } | null;
        sales: {
          id: number;
          sale_number: string;
          sale_date: string;
          prescription_note: string | null;
          prescription_image_path: string | null;
          customers: { name: string; phone: string | null; address: string | null } | null;
        } | null;
      }[]
    >(),
    storeId ? supabase.from("stores").select("id, name, gstin, address, phone").eq("id", storeId).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  // purchase_price per batch for saleItemsBreakdown's COGS calc below —
  // fetched separately via v_medicine_batches (see that query's comment
  // above) rather than an embed, then merged here by batch_id. Comes back
  // null for roles without cost visibility, same as if the embed had
  // returned a masked value.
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

  // Cost value at risk for the Expiring tab: stock is valued at purchase cost (what is actually
  // lost if it can't be sold or returned), not MRP. Same masked view as above, so it is simply
  // absent (null) for roles without cost visibility.
  const expiringCostByBatch = new Map<number, number>();
  const expiringBatchIds = (expiring ?? []).map((row) => row.batch_id);
  if (expiringBatchIds.length > 0) {
    const { data: expCosts } = await supabase
      .from("v_medicine_batches")
      .select("id, purchase_price")
      .in("id", expiringBatchIds)
      .returns<{ id: number; purchase_price: number | null }[]>();
    for (const row of expCosts ?? []) {
      if (row.purchase_price !== null) expiringCostByBatch.set(row.id, row.purchase_price);
    }
  }

  // Last-purchased supplier per low-stock medicine, so the Low Stock tab can
  // offer a one-click "Reorder from X" action instead of just a bare alert.
  const lowStockMedicineIds = (lowStock ?? []).map((row) => row.medicine_id);
  const expiringMedicineIds = (expiring ?? []).map((row) => row.medicine_id);
  const targetMedicineIds = Array.from(new Set([...lowStockMedicineIds, ...expiringMedicineIds]));
  const lastSupplierByMedicine = new Map<
    number,
    { supplierId: number; supplierName: string; purchaseId: number; purchaseItemId: number }
  >();
  // Sales velocity per low-stock medicine, so "reorder now" comes with a
  // sense of urgency instead of just a bare threshold — a medicine selling
  // 20/week with 10 left is a different situation than one selling 1/week.
  // Fixed 30-day lookback: long enough to smooth out day-to-day noise, short
  // enough to reflect current demand rather than months-old buying patterns.
  const VELOCITY_WINDOW_DAYS = 30;
  const velocityWindowStart = new Date();
  velocityWindowStart.setDate(velocityWindowStart.getDate() - VELOCITY_WINDOW_DAYS);
  const velocityWindowStartISO = velocityWindowStart.toISOString();
  const unitsMovedByMedicine = new Map<number, number>();

  if (targetMedicineIds.length > 0) {
    // id/purchase_id are pulled alongside supplier info so the Expiring
    // tab's "Return (Debit Note)" action can open PurchaseReturnDialog
    // pre-scoped to this medicine's actual most-recent purchase, instead of
    // just linking to the supplier's purchase list.
    let recentPurchaseItemsQuery = supabase
      .from("purchase_items")
      .select("id, medicine_id, purchase_id, purchases!inner(purchase_date, supplier_id, suppliers(name))")
      .in("medicine_id", targetMedicineIds);
    if (storeId) {
      recentPurchaseItemsQuery = recentPurchaseItemsQuery.eq("purchases.store_id", storeId);
    }

    let velocityQuery = supabase
      .from("sale_items")
      .select("medicine_id, quantity, free_quantity, sales!inner(sale_date, status, store_id)")
      .in("medicine_id", targetMedicineIds)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", velocityWindowStartISO);
    if (storeId) {
      velocityQuery = velocityQuery.eq("sales.store_id", storeId);
    }

    // Independent of each other — fire both together instead of paying two
    // sequential round-trips after the main batch above already resolved.
    const [{ data: recentPurchaseItems }, { data: recentSaleItems }] = await Promise.all([
      recentPurchaseItemsQuery.returns<
        {
          id: number;
          medicine_id: number;
          purchase_id: number;
          purchases: { purchase_date: string; supplier_id: number; suppliers: { name: string } | null };
        }[]
      >(),
      velocityQuery.returns<{ medicine_id: number; quantity: number; free_quantity: number }[]>(),
    ]);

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
          purchaseId: row.purchase_id,
          purchaseItemId: row.id,
        });
      }
    }
    for (const row of recentSaleItems ?? []) {
      unitsMovedByMedicine.set(
        row.medicine_id,
        (unitsMovedByMedicine.get(row.medicine_id) ?? 0) + row.quantity + row.free_quantity,
      );
    }
  }

  const lowStockWithSupplier = (lowStock ?? []).map((row) => {
    const unitsMoved = unitsMovedByMedicine.get(row.medicine_id) ?? 0;
    const unitsPerWeek = unitsMoved > 0 ? Math.round((unitsMoved / VELOCITY_WINDOW_DAYS) * 7 * 10) / 10 : null;
    const daysOfStockLeft =
      unitsMoved > 0 ? Math.round(row.total_quantity_on_hand / (unitsMoved / VELOCITY_WINDOW_DAYS)) : null;
    return {
      ...row,
      lastSupplierId: lastSupplierByMedicine.get(row.medicine_id)?.supplierId ?? null,
      lastSupplierName: lastSupplierByMedicine.get(row.medicine_id)?.supplierName ?? null,
      unitsPerWeek,
      daysOfStockLeft,
    };
  });

  const expiringWithSupplier = (expiring ?? []).map((row) => ({
    ...row,
    costAtRisk: expiringCostByBatch.has(row.batch_id)
      ? Math.round(expiringCostByBatch.get(row.batch_id)! * row.quantity_on_hand * 100) / 100
      : null,
    lastSupplierId: lastSupplierByMedicine.get(row.medicine_id)?.supplierId ?? null,
    lastSupplierName: lastSupplierByMedicine.get(row.medicine_id)?.supplierName ?? null,
    // Best-guess link, not a guaranteed exact trace: medicine_batches has no
    // stored reference back to the purchase that created it (a batch can
    // also come from a stock adjustment, or be topped up by more than one
    // purchase). Using this medicine's single most-recent purchase is the
    // closest approximation without a schema change — PurchaseReturnDialog's
    // own RPC still validates the real returnable quantity, so a wrong guess
    // here can under- but never over-return.
    lastPurchaseId: lastSupplierByMedicine.get(row.medicine_id)?.purchaseId ?? null,
    lastPurchaseItemId: lastSupplierByMedicine.get(row.medicine_id)?.purchaseItemId ?? null,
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
    const split = splitBucket(sale, amount);
    if (split) {
      // Paid partly in cash and partly by UPI: each share goes under its own mode.
      metric.cashTotal += split.cash;
      metric.upiTotal += split.upi;
    } else if (sale.payment_mode === "cash") metric.cashTotal += amount;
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
    payment_mode: paymentModeLabel(sale),
    customer_name: sale.customers ? sale.customers.name : null,
    customer_phone: sale.customers ? sale.customers.phone : null,
  }));

  // Company/brand names are free-typed per medicine, so the same real brand
  // routinely appears as several raw spellings ("SKM" / "Skm", "HIMALAYA
  // NUTRA" / "Himalaya Nutravedics") — found live 2026-08-21 while verifying
  // the Company Wise report against a real store: near-duplicate brands were
  // fragmenting into separate rows/subtotals instead of one. Resolve every
  // raw company string to one canonical label per case/whitespace-insensitive
  // key (same normalization convention as medicines_store_name_key — see
  // brain.md — punctuation is deliberately left alone, only case/spacing is
  // folded). Built from every source that carries a medicines.company value,
  // scanned in the same order companyByMedicine already used below, so both
  // the sales-side (byCompany/companyDetailMap) and stock-side
  // (companyByMedicine/stockStatement) grouping resolve to the identical
  // label for the same real brand — otherwise the Company Wise tab's "Full
  // Report" (which cross-references the two by company name) silently drops
  // rows for whichever spelling didn't win.
  const normalizeCompanyKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const companyCanonicalMap = new Map<string, string>();
  const registerCompanyLabel = (raw: string | null | undefined) => {
    if (!raw || !raw.trim()) return;
    const key = normalizeCompanyKey(raw);
    if (!companyCanonicalMap.has(key)) companyCanonicalMap.set(key, raw.trim());
  };
  const resolveCompany = (raw: string | null | undefined): string => {
    if (!raw || !raw.trim()) return "Unspecified";
    return companyCanonicalMap.get(normalizeCompanyKey(raw)) ?? raw.trim();
  };
  for (const item of saleItemsBreakdown ?? []) registerCompanyLabel(item.medicines?.company);
  for (const sourceRows of [currentStock, purchasedInRange, saleReturnItems, purchaseReturnItems, stockAdjustments]) {
    for (const row of sourceRows ?? []) registerCompanyLabel(row.medicines?.company);
  }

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

  const companyDetailMap = new Map<string, { totalQty: number; totalFreeQty: number; totalRev: number; products: Map<string, { qty: number; freeQty: number; rev: number }> }>();

  for (const item of saleItemsBreakdown ?? []) {
    const { lineInclusive, lineTaxable } = computeLineGst(item, item.sales.sale_date);
    // Cost covers every unit that left the shelf (paid + free) — a free unit
    // still cost the store money, matching the same fix in gross-profit/page.tsx.
    // medicine_batches.purchase_price is now always GST-exclusive (see the
    // 2026-09-10 normalize-purchase-price migration) — no division needed;
    // see gross-profit/page.tsx's identical comment for the pre-fix-batch caveat.
    const costTaxable = (item.quantity + item.free_quantity) * (item.batch_id !== null ? (batchCostById.get(item.batch_id) ?? 0) : 0);
    const profit = lineTaxable - costTaxable;

    const productName = item.medicines?.name ?? "Unknown";
    const companyName = resolveCompany(item.medicines?.company);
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

  let supplierReturnsQuery = supabase
    .from("supplier_returns")
    .select("id, return_number, return_date, total_credit, reason, suppliers(id, name)")
    .gte("return_date", startDateISO)
    .lte("return_date", endDateISO)
    .order("return_date", { ascending: false })
    .order("id", { ascending: false });
  let supplierReturnItemsQuery = supabase
    .from("supplier_return_items")
    .select("quantity, medicines(name, company), supplier_returns!inner(return_date, store_id)")
    .gte("supplier_returns.return_date", startDateISO)
    .lte("supplier_returns.return_date", endDateISO);
  if (storeId) {
    supplierReturnsQuery = supplierReturnsQuery.eq("store_id", storeId);
    supplierReturnItemsQuery = supplierReturnItemsQuery.eq("supplier_returns.store_id", storeId);
  }
  const [{ data: supplierReturns }, { data: supplierReturnItems }] = await Promise.all([
    supplierReturnsQuery.returns<
      { id: number; return_number: string; return_date: string; total_credit: number; reason: string | null; suppliers: { id: number; name: string } | null }[]
    >(),
    supplierReturnItemsQuery.returns<{ quantity: number; medicines: { name: string; company: string | null } | null }[]>(),
  ]);
  // Stock sent back to suppliers either way (against a purchase, or Return to Supplier): both left the shelf.
  const returnedToSupplierItems = [...(purchaseReturnItems ?? []), ...(supplierReturnItems ?? [])];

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
    // Return to Supplier (SRET-…, no original purchase). Read on its own so a missing table (migration not yet
    // applied) only empties this list instead of failing the page.
    supplierReturns: (supplierReturns ?? []).map((r) => ({
      id: r.id,
      returnNumber: r.return_number,
      returnDate: r.return_date,
      amount: Number(r.total_credit),
      reason: r.reason,
      reference: r.suppliers?.name ?? "—",
      targetId: r.suppliers?.id ?? null,
    })),
  };

  // An adjustment's undo can fall outside the selected date range, so which
  // rows are already undone is looked up by id, not from the in-range list.
  const adjustmentIds = (stockAdjustments ?? []).map((row) => row.id);
  const { data: undoneRows } = adjustmentIds.length
    ? await supabase.from("stock_adjustments").select("reversal_of").in("reversal_of", adjustmentIds)
    : { data: [] as { reversal_of: number | null }[] };
  const undoneIds = new Set((undoneRows ?? []).map((r) => r.reversal_of));
  const canUndoAdjustments = profile ? canEditInventory(profile.role) : false;

  const stockIssues = (stockAdjustments ?? []).map((row) => ({
    id: row.id,
    isUndo: row.reversal_of !== null,
    isUndone: undoneIds.has(row.id),
    canUndo: canUndoAdjustments && row.reversal_of === null && !undoneIds.has(row.id),
    medicineName: row.medicines?.name ?? "Unknown",
    quantityDelta: row.quantity_delta,
    reason: row.reason,
    note: row.note,
    createdAt: row.created_at,
  }));

  // Stock Statement: opening stock isn't stored anywhere (only the live
  // current quantity is), so it's reconstructed by taking current stock and
  // reversing every movement type that happened during the selected period.
  // current = opening + received + adjustmentsNet + saleReturns - issued - purchaseReturns
  // => opening = current - received - adjustmentsNet - saleReturns + issued + purchaseReturns
  //
  // Redesigned 2026-08-07 to match a real distributor's own printed "Stock &
  // Sales Analysis" format (Suraj shared a photo): Opening/Receipt/Issue/
  // Closing, each split into Qty + Value, plus a Dump Qty column — one
  // merged table keyed by medicine with company shown alongside, no more
  // separate "by company" view/toggle (was two clicks to see what's now
  // always visible in one place).
  type MedicineRef = { name: string; company: string | null } | null;
  const sumByKey = <T extends { medicines: MedicineRef }>(
    rows: T[],
    valueFn: (row: T) => number,
  ) => {
    const map = new Map<string, number>();
    for (const row of rows) {
      if (!row.medicines) continue;
      map.set(row.medicines.name, (map.get(row.medicines.name) ?? 0) + valueFn(row));
    }
    return map;
  };

  // Every medicine's company, scanned from whichever source has it — mainly
  // currentStock (medicine_batches), since virtually every medicine with any
  // in-period activity already has at least one batch row (even at 0 qty).
  const companyByMedicine = new Map<string, string>();
  for (const sourceRows of [currentStock, purchasedInRange, saleReturnItems, returnedToSupplierItems, stockAdjustments]) {
    for (const row of sourceRows ?? []) {
      if (row.medicines && !companyByMedicine.has(row.medicines.name)) {
        companyByMedicine.set(row.medicines.name, resolveCompany(row.medicines.company));
      }
    }
  }

  const currentQty = sumByKey(currentStock ?? [], (r) => r.quantity_on_hand);
  const currentValue = sumByKey(currentStock ?? [], (r) => r.quantity_on_hand * r.purchase_price);
  // Includes free_quantity — a "buy 10 get 2 free" purchase physically adds
  // 12 units to the batch, and Closing/Opening reconstruction below treats
  // the batch's real quantity_on_hand as ground truth, so Receipt has to
  // count the same units Closing does or the opening-stock reconstruction
  // silently invents phantom "opening stock" equal to the free units.
  const receiptQtyMap = sumByKey(purchasedInRange ?? [], (r) => r.quantity + r.free_quantity);
  const saleReturnQtyMap = sumByKey(saleReturnItems ?? [], (r) => r.quantity);
  const purchaseReturnQtyMap = sumByKey(returnedToSupplierItems, (r) => r.quantity);
  const adjustmentNetMap = sumByKey(stockAdjustments ?? [], (r) => r.quantity_delta);
  // "Dump" = stock written off as damaged/expired/lost within the period —
  // a subset of adjustments, not the net (opening-stock/found/correction
  // entries add stock and aren't a dump). quantity_delta is negative for a
  // removal, so negate it to report a positive dumped quantity.
  const dumpQtyMap = sumByKey(
    (stockAdjustments ?? []).filter((r) => r.reason === "damaged" || r.reason === "expired" || r.reason === "lost"),
    (r) => -r.quantity_delta,
  );

  const allStockStatementKeys = new Set<string>([
    ...currentQty.keys(), ...receiptQtyMap.keys(), ...byProduct.keys(),
    ...saleReturnQtyMap.keys(), ...purchaseReturnQtyMap.keys(), ...adjustmentNetMap.keys(),
  ]);

  const stockStatement = Array.from(allStockStatementKeys)
    .map((name) => {
      const closingQty = currentQty.get(name) ?? 0;
      const receiptQty = receiptQtyMap.get(name) ?? 0;
      const issueQty = byProduct.get(name)?.qty ?? 0; // paid + free units that left the shelf
      const issueFreeQty = byProduct.get(name)?.freeQty ?? 0;
      const issueValue = byProduct.get(name)?.revenue ?? 0; // paid-only, free = ₹0 billed
      const saleReturnQty = saleReturnQtyMap.get(name) ?? 0;
      const purchaseReturnQty = purchaseReturnQtyMap.get(name) ?? 0;
      const adjustmentNet = adjustmentNetMap.get(name) ?? 0;
      // Reconstructed, not stored — can come out negative for stock whose
      // real history predates what the store's movement records cover (e.g.
      // stock that existed before this store started using RxSync). Physical
      // stock can't be negative, so floor it at 0 for display rather than
      // show a number that would look like a bug to the store owner.
      const openingQty = Math.max(0, closingQty - receiptQty - adjustmentNet - saleReturnQty + issueQty + purchaseReturnQty);
      const closingValue = currentValue.get(name) ?? 0;
      // Average cost per unit, derived from current closing stock's own
      // value — the only cost basis available without re-deriving the full
      // purchase discount/scheme/GST formula a second time in this file.
      // Falls back to 0 for a medicine currently holding no batch at all (an
      // edge case; its opening/receipt VALUE can't be estimated this way,
      // though its quantities are still exact).
      const avgCost = closingQty > 0 ? closingValue / closingQty : 0;

      return {
        name,
        company: companyByMedicine.get(name) ?? "Unspecified",
        openingQty,
        openingValue: openingQty * avgCost,
        receiptQty,
        receiptValue: receiptQty * avgCost,
        issueQty,
        issueFreeQty,
        issueValue,
        closingQty,
        closingValue,
        dumpQty: dumpQtyMap.get(name) ?? 0,
      };
    })
  const scheduleHRecords = (scheduleHRaw ?? [])
    .filter((item) => item.medicines?.prescription_required || item.sales?.prescription_note || item.sales?.prescription_image_path)
    .map((item) => ({
      id: item.id,
      saleId: item.sales?.id ?? 0,
      saleNumber: item.sales?.sale_number ?? "—",
      saleDate: item.sales?.sale_date ?? "",
      customerName: item.sales?.customers?.name ?? "Walk-in Patient",
      customerPhone: item.sales?.customers?.phone ?? null,
      customerAddress: item.sales?.customers?.address ?? null,
      medicineName: item.medicines?.name ?? "Unknown Medicine",
      genericName: item.medicines?.generic_name ?? null,
      company: item.medicines?.company ?? null,
      isPrescriptionRequired: Boolean(item.medicines?.prescription_required),
      batchNo: item.medicine_batches?.batch_no ?? "—",
      expiryDate: item.medicine_batches?.expiry_date ?? "",
      quantity: item.quantity,
      freeQuantity: item.free_quantity,
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.quantity) * Number(item.unit_price),
      prescriptionNote: item.sales?.prescription_note ?? null,
      prescriptionImagePath: item.sales?.prescription_image_path ?? null,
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
        expiring={expiringWithSupplier}
        invoices={invoices}
        productBreakdown={productBreakdown}
        companyBreakdown={companyBreakdown}
        areaBreakdown={areaBreakdown}
        stockistBreakdown={stockistBreakdown}
        creditNotes={creditNotes}
        stockIssues={stockIssues}
        stockStatement={stockStatement}
        companyDetails={companyDetails}
        scheduleHRecords={scheduleHRecords}
        storeInfo={storeInfo ?? null}
        fromParam={fromParam}
        toParam={toParam}
        costVisible={profile ? canViewPurchaseCost(profile.role) : false}
        canReturnToSupplier={canUndoAdjustments}
      />
    </div>
  );
}
