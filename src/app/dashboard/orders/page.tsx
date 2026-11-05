import { istDateKey } from "@/lib/stock-insights";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { aggregateSales, type OpenShortbook, type ReorderMedicine, type SaleQtyLine } from "@/lib/reorder";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { OrdersTab, type PoRow } from "./orders-tab";
import { ReorderTab } from "./reorder-tab";
import { ShortbookTab, type ShortbookRow } from "./shortbook-tab";

type Tab = "shortbook" | "reorder" | "orders";
type Supabase = Awaited<ReturnType<typeof createClient>>;

const MAX_SALE_PAGES = 40;

/** Shortbook + (for the entries that name a catalogue medicine) stock on hand and selling price. */
async function loadShortbook(supabase: Supabase, storeId: number) {
  const { data: entries, error } = await supabase
    .from("shortbook_entries")
    .select("id, medicine_id, item_name, quantity, customer_id, customer_name, customer_phone, notify_when_available, note, status, created_at")
    .eq("store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(400);
  const list = entries ?? [];
  const medicineIds = [...new Set(list.map((e) => e.medicine_id as number | null).filter((x): x is number => x != null))];
  const info = new Map<number, { price: number; unit: string | null; onHand: number }>();
  if (medicineIds.length) {
    const [{ data: meds }, { data: batches }] = await Promise.all([
      supabase.from("medicines").select("id, selling_price, unit_label").eq("store_id", storeId).in("id", medicineIds),
      supabase
        .from("medicine_batches")
        .select("medicine_id, quantity_on_hand, expiry_date")
        .eq("store_id", storeId)
        .gt("quantity_on_hand", 0)
        .in("medicine_id", medicineIds),
    ]);
    const today = istDateKey(new Date());
    for (const m of meds ?? []) info.set(m.id as number, { price: Number(m.selling_price), unit: (m.unit_label as string | null) ?? null, onHand: 0 });
    for (const b of batches ?? []) {
      if ((b.expiry_date as string) < today) continue; // expired stock cannot be sold
      const i = info.get(b.medicine_id as number);
      if (i) i.onHand += Number(b.quantity_on_hand);
    }
  }
  const rows: ShortbookRow[] = list.map((e) => {
    const i = e.medicine_id != null ? info.get(e.medicine_id as number) : undefined;
    return {
      id: e.id as number,
      medicineId: (e.medicine_id as number | null) ?? null,
      itemName: e.item_name as string,
      quantity: Number(e.quantity),
      customerId: (e.customer_id as number | null) ?? null,
      customerName: (e.customer_name as string | null) ?? null,
      customerPhone: (e.customer_phone as string | null) ?? null,
      notifyWhenAvailable: !!e.notify_when_available,
      note: (e.note as string | null) ?? null,
      status: e.status as ShortbookRow["status"],
      createdAt: e.created_at as string,
      onHand: i ? i.onHand : null,
      sellingPrice: i ? i.price : null,
      unitLabel: i?.unit ?? null,
    };
  });
  return { rows, failed: !!error };
}

async function loadReorder(supabase: Supabase, storeId: number) {
  const sinceIso = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const today = istDateKey(new Date());
  let failed = false;

  // Completed-sale lines of the last 60 days, newest first, read page by page.
  const salesLines: SaleQtyLine[] = [];
  for (let page = 0; page < MAX_SALE_PAGES; page++) {
    const { data, error } = await supabase
      .from("sale_items")
      .select("medicine_id, quantity, sales!inner(sale_date, status, store_id)")
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", sinceIso)
      .order("id", { ascending: false })
      .range(page * 1000, page * 1000 + 999)
      .returns<Array<{ medicine_id: number; quantity: number; sales: { sale_date: string } | null }>>();
    if (error) {
      failed = true;
      break;
    }
    for (const r of data ?? []) if (r.sales) salesLines.push({ medicineId: r.medicine_id, quantity: Number(r.quantity), saleDate: r.sales.sale_date });
    if ((data?.length ?? 0) < 1000) break;
  }
  const sold = aggregateSales(salesLines);
  const soldIds = new Set(sold.map((s) => s.medicineId));

  const [medsRes, batchesRes, sbRes, supRes, purRes] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase.from("medicines").select("id, name, unit_label, selling_price").eq("store_id", storeId).eq("is_active", true).order("id").range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from("medicine_batches").select("medicine_id, quantity_on_hand, expiry_date").eq("store_id", storeId).gt("quantity_on_hand", 0).order("id").range(from, to),
    ),
    supabase.from("shortbook_entries").select("id, medicine_id, item_name, quantity").eq("store_id", storeId).eq("status", "open"),
    supabase.from("suppliers").select("id, name").eq("store_id", storeId).order("name"),
    // Newest first: the first row seen for a medicine is its last supplier and last rate.
    // Paged (newest first): a plain .limit() stops at 1,000 rows, so older medicines lost their last supplier and rate.
    fetchAllRows<{ medicine_id: number; unit_cost: number; purchases: { supplier_id: number | null } | null }>(
      (from, to) =>
        supabase
          .from("purchase_items")
          .select("medicine_id, unit_cost, purchases!inner(supplier_id, store_id)")
          .eq("purchases.store_id", storeId)
          .order("id", { ascending: false })
          .range(from, to)
          .returns<Array<{ medicine_id: number; unit_cost: number; purchases: { supplier_id: number | null } | null }>>(),
      { maxRows: 50_000 },
    ),
  ]);
  if (medsRes.error || batchesRes.error || sbRes.error || supRes.error || purRes.error) failed = true;

  const onHand = new Map<number, number>();
  for (const b of batchesRes.data) {
    if ((b.expiry_date as string) < today) continue;
    onHand.set(b.medicine_id as number, (onHand.get(b.medicine_id as number) ?? 0) + Number(b.quantity_on_hand));
  }
  const last = new Map<number, { supplierId: number | null; rate: number }>();
  for (const p of purRes.data ?? []) if (!last.has(p.medicine_id)) last.set(p.medicine_id, { supplierId: p.purchases?.supplier_id ?? null, rate: Number(p.unit_cost) });

  const shortbook: OpenShortbook[] = (sbRes.data ?? []).map((e) => ({
    id: e.id as number,
    medicineId: (e.medicine_id as number | null) ?? null,
    itemName: e.item_name as string,
    quantity: Number(e.quantity),
  }));
  const sbIds = new Set(shortbook.map((s) => s.medicineId).filter((x): x is number => x != null));

  // Only medicines that sold recently (or sit in the shortbook) can ever need ordering: keeps the payload small.
  const medicines: ReorderMedicine[] = medsRes.data
    .filter((m) => soldIds.has(m.id as number) || sbIds.has(m.id as number))
    .map((m) => ({
      id: m.id as number,
      name: m.name as string,
      unitLabel: (m.unit_label as string) ?? "",
      onHand: onHand.get(m.id as number) ?? 0,
      sellingPrice: Number(m.selling_price),
      lastSupplierId: last.get(m.id as number)?.supplierId ?? null,
      lastRate: last.get(m.id as number)?.rate ?? null,
    }));
  const suppliers = (supRes.data ?? []).map((s) => ({ id: s.id as number, name: s.name as string }));
  return { medicines, sold: sold.filter((s) => medicines.some((m) => m.id === s.medicineId)), shortbook, suppliers, failed };
}

async function loadOrders(supabase: Supabase, storeId: number) {
  const { data, error } = await supabase
    .from("purchase_orders")
    .select(
      "id, po_number, status, supplier_id, expected_on, notes, created_at, suppliers(name, phone), purchase_order_items(id, medicine_id, item_name, ordered_qty, received_qty, rate)",
    )
    .eq("store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<
      Array<{
        id: number;
        po_number: string;
        status: PoRow["status"];
        supplier_id: number | null;
        expected_on: string | null;
        notes: string | null;
        created_at: string;
        suppliers: { name: string; phone: string | null } | null;
        purchase_order_items: Array<{ id: number; medicine_id: number | null; item_name: string; ordered_qty: number; received_qty: number; rate: number | null }>;
      }>
    >();
  const orders: PoRow[] = (data ?? []).map((o) => ({
    id: o.id,
    poNumber: o.po_number,
    status: o.status,
    supplierId: o.supplier_id,
    supplierName: o.suppliers?.name ?? null,
    supplierPhone: o.suppliers?.phone ?? null,
    expectedOn: o.expected_on,
    notes: o.notes,
    createdAt: o.created_at,
    items: [...o.purchase_order_items]
      .sort((a, b) => a.id - b.id)
      .map((i) => ({
        id: i.id,
        medicineId: i.medicine_id,
        itemName: i.item_name,
        orderedQty: Number(i.ordered_qty),
        receivedQty: Number(i.received_qty),
        rate: i.rate == null ? null : Number(i.rate),
      })),
  }));
  return { orders, failed: !!error };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; po?: string }> }) {
  const sp = await searchParams;
  const t = await getTranslations("Orders");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");

  // Staff may only use the shortbook (purchase orders carry purchase rates).
  const canWrite = profile.role === "owner" || profile.role === "pharmacist" || profile.role === "accountant";
  const requested = (["shortbook", "reorder", "orders"] as const).find((x) => x === sp.tab) ?? "shortbook";
  const tab: Tab = canWrite ? requested : "shortbook";
  const supabase = await createClient();
  const storeName = profile.store?.name ?? "";

  const tabs: Array<{ key: Tab; label: string }> = [{ key: "shortbook", label: t("tabs.shortbook") }];
  if (canWrite) tabs.push({ key: "reorder", label: t("tabs.reorder") }, { key: "orders", label: t("tabs.orders") });

  let body: React.ReactNode;
  if (tab === "shortbook") {
    const sb = await loadShortbook(supabase, profile.store_id);
    body = <ShortbookTab entries={sb.rows} canWrite={canWrite} storeName={storeName} loadFailed={sb.failed} />;
  } else if (tab === "reorder") {
    const r = await loadReorder(supabase, profile.store_id);
    body = <ReorderTab medicines={r.medicines} sold={r.sold} shortbook={r.shortbook} suppliers={r.suppliers} loadFailed={r.failed} />;
  } else {
    const o = await loadOrders(supabase, profile.store_id);
    const poId = sp.po && /^\d+$/.test(sp.po) ? Number(sp.po) : null;
    body = <OrdersTab orders={o.orders} selectedId={poId} storeName={storeName} loadFailed={o.failed} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      <PageIntro title={t("title")} description={t("subtitle")} />
      {tabs.length > 1 ? (
        <nav aria-label={t("title")} className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/50 p-1 sm:inline-flex sm:w-fit sm:grid-cols-none">
          {tabs.map((x) => (
            <Link
              key={x.key}
              href={`/dashboard/orders?tab=${x.key}`}
              aria-current={tab === x.key ? "page" : undefined}
              className={cn(
                "flex h-11 items-center justify-center whitespace-nowrap rounded-lg px-2 text-sm font-medium transition-colors sm:h-9 sm:px-5",
                tab === x.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {x.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {body}
    </div>
  );
}
