import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, Clock, PackageX, ShoppingBag, Undo2, Wallet } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WhatsAppIcon } from "@/components/support-whatsapp";
import { RecordSupplierPaymentDialog } from "../../record-supplier-payment-dialog";
import { getCurrentProfile, canEditInventory, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { todayKeyIST } from "@/lib/date-utils";
import { aggregateSales, buildReorderRows, DEFAULT_LEAD_DAYS, DEFAULT_SAFETY_DAYS } from "@/lib/reorder";
import {
  buildSupplierOrderWhatsAppText,
  pickSupplierExpiringBatches,
  pickSupplierNotSelling,
  summarizeSupplierPayable,
  type VisitBatchInput,
} from "@/lib/supplier-visit";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

function shortDayMon(ymd: string): string {
  const ts = Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(ts)) return ymd;
  return new Date(ts).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short" });
}

function shortExpMmYy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-\d{2}$/);
  return m ? `${m[2]}/${m[1].slice(2)}` : ymd;
}

export default async function SupplierVisitPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supplierId = Number(id);
  if (!Number.isInteger(supplierId) || supplierId <= 0) notFound();

  const t = await getTranslations("SupplierVisit");
  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  if (!storeId) notFound();

  const canSeeCost = profile ? canViewPurchaseCost(profile.role) : false;
  const canEdit = profile ? canEditInventory(profile.role) : false;
  const todayYmd = todayKeyIST();
  const cutoff60 = new Date(Date.parse(`${todayYmd}T00:00:00Z`) - 60 * 86_400_000).toISOString();

  const supabase = await createClient();

  type PurchaseItemRow = { medicine_id: number; batch_id: number | null; unit_cost: number; purchases: { supplier_id: number; purchase_date: string } | null };
  type MedicineRow = { id: number; name: string; unit_label: string; selling_price: number };
  type SaleLineRow = { medicine_id: number; quantity: number; sales: { sale_date: string; status: string } | null };

  const [
    { data: supplier },
    { data: store },
    { data: supplierPurchases },
    purchaseItems,
    medicinesRes,
    batchesRes,
    salesRes,
    { data: shortbook },
  ] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name, phone, gst_no, payable_balance, credit_days")
      .eq("id", supplierId)
      .eq("store_id", storeId)
      .maybeSingle<{
        id: number;
        name: string;
        phone: string | null;
        gst_no: string | null;
        payable_balance: number;
        credit_days: number | null;
      }>(),
    supabase.from("stores").select("name").eq("id", storeId).maybeSingle<{ name: string }>(),
    supabase
      .from("purchases")
      .select("id, purchase_date, total, amount_paid")
      .eq("store_id", storeId)
      .eq("supplier_id", supplierId)
      .order("purchase_date", { ascending: false })
      .limit(200)
      .returns<{ id: number; purchase_date: string; total: number; amount_paid: number }[]>(),
    fetchAllRows<PurchaseItemRow>((from, to) =>
      supabase
        .from("purchase_items")
        .select("medicine_id, batch_id, unit_cost, purchases!inner(supplier_id, purchase_date, store_id)")
        .eq("purchases.store_id", storeId)
        .order("id", { ascending: false })
        .range(from, to)
        .returns<PurchaseItemRow[]>(),
    ),
    fetchAllRows<MedicineRow>((from, to) =>
      supabase
        .from("medicines")
        .select("id, name, unit_label, selling_price")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("id")
        .range(from, to)
        .returns<MedicineRow[]>(),
    ),
    canSeeCost
      ? fetchAllRows<{ id: number; medicine_id: number; batch_no: string | null; expiry_date: string | null; quantity_on_hand: number; purchase_price: number | null }>((from, to) =>
          supabase
            .from("v_medicine_batches")
            .select("id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price")
            .eq("store_id", storeId)
            .gt("quantity_on_hand", 0)
            .order("id")
            .range(from, to),
        )
      : fetchAllRows<{ id: number; medicine_id: number; batch_no: string | null; expiry_date: string | null; quantity_on_hand: number }>((from, to) =>
          supabase
            .from("medicine_batches")
            .select("id, medicine_id, batch_no, expiry_date, quantity_on_hand")
            .eq("store_id", storeId)
            .gt("quantity_on_hand", 0)
            .order("id")
            .range(from, to),
        ),
    fetchAllRows<SaleLineRow>((from, to) =>
      supabase
        .from("sale_items")
        .select("medicine_id, quantity, sales!inner(sale_date, status, store_id)")
        .eq("sales.store_id", storeId)
        .eq("sales.status", "completed")
        .gte("sales.sale_date", cutoff60)
        .order("id")
        .range(from, to)
        .returns<SaleLineRow[]>(),
    ),
    supabase
      .from("shortbook_entries")
      .select("id, medicine_id, item_name, quantity")
      .eq("store_id", storeId)
      .in("status", ["open", "ordered"])
      .returns<{ id: number; medicine_id: number | null; item_name: string; quantity: number }[]>(),
  ]);

  if (!supplier) notFound();

  const medicines = medicinesRes.data ?? [];
  const medMap = new Map(medicines.map((m) => [m.id, m]));
  const lastByMed = new Map<number, { supplierId: number; rate: number }>();
  // Who actually sold us each batch (its latest purchase bill): a batch to return goes back to THAT supplier,
  // even if the medicine was last bought from someone else.
  const supplierByBatch = new Map<number, number>();
  for (const pi of purchaseItems.data ?? []) {
    if (!pi.purchases) continue;
    if (pi.batch_id != null && !supplierByBatch.has(pi.batch_id)) supplierByBatch.set(pi.batch_id, pi.purchases.supplier_id);
    if (lastByMed.has(pi.medicine_id)) continue;
    lastByMed.set(pi.medicine_id, { supplierId: pi.purchases.supplier_id, rate: Number(pi.unit_cost) });
  }

  const onHandByMed = new Map<number, number>();
  const visitBatches: VisitBatchInput[] = (batchesRes.data ?? []).map((b) => {
    const qty = Number(b.quantity_on_hand);
    onHandByMed.set(b.medicine_id, (onHandByMed.get(b.medicine_id) ?? 0) + qty);
    return {
      batchId: b.id,
      medicineId: b.medicine_id,
      medicineName: medMap.get(b.medicine_id)?.name ?? `#${b.medicine_id}`,
      batchNo: b.batch_no,
      expiryDate: b.expiry_date,
      quantityOnHand: qty,
      purchasePrice: canSeeCost && "purchase_price" in b && b.purchase_price != null ? Number(b.purchase_price) : null,
      lastSupplierId: supplierByBatch.get(b.id) ?? lastByMed.get(b.medicine_id)?.supplierId ?? null,
    };
  });

  // 1. Payable
  const payable = summarizeSupplierPayable({
    payableBalance: Number(supplier.payable_balance),
    creditDays: supplier.credit_days,
    todayYmd,
    purchases: (supplierPurchases ?? []).map((p) => ({
      id: p.id,
      purchaseDate: p.purchase_date,
      total: Number(p.total),
      amountPaid: Number(p.amount_paid),
    })),
  });

  // 2. Expiring / expired stock from this supplier (≤ 90 days)
  const expiring = pickSupplierExpiringBatches({
    supplierId,
    todayYmd,
    batches: visitBatches,
    horizonDays: 90,
  });

  // 3. Not selling (60+ days)
  const saleLines = (salesRes.data ?? [])
    .filter((s) => s.sales)
    .map((s) => ({ medicineId: s.medicine_id, quantity: Number(s.quantity), saleDate: s.sales!.sale_date }));
  const soldLast60Ids = new Set(saleLines.map((s) => s.medicineId));
  const unitByMed = new Map((medicines ?? []).map((m) => [m.id, m.unit_label]));
  const deadStock = pickSupplierNotSelling({
    supplierId,
    batches: visitBatches,
    soldLast60DaysMedicineIds: soldLast60Ids,
    unitByMedicine: unitByMed,
  });

  // 4. Order from him (shortbook + reorder)
  const soldTotals = aggregateSales(saleLines);
  const reorderRows = buildReorderRows(
    (medicines ?? []).map((m) => {
      const last = lastByMed.get(m.id);
      return {
        id: m.id,
        name: m.name,
        unitLabel: m.unit_label,
        onHand: onHandByMed.get(m.id) ?? 0,
        sellingPrice: Number(m.selling_price),
        lastSupplierId: last?.supplierId ?? null,
        lastRate: canSeeCost ? (last?.rate ?? null) : null,
      };
    }),
    soldTotals,
    (shortbook ?? []).map((e) => ({ id: e.id, medicineId: e.medicine_id, itemName: e.item_name, quantity: Number(e.quantity) })),
    DEFAULT_LEAD_DAYS,
    DEFAULT_SAFETY_DAYS,
  );
  const orderItems = reorderRows
    .filter((r) => r.supplierId === supplierId && r.suggestedQty > 0)
    .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || b.suggestedQty - a.suggestedQty);

  const whatsappText =
    orderItems.length > 0
      ? buildSupplierOrderWhatsAppText({
          storeName: store?.name ?? "RxSync Pharmacy",
          supplierName: supplier.name,
          items: orderItems.map((i) => ({ name: i.name, qty: i.suggestedQty, unitLabel: i.unitLabel || "unit" })),
        })
      : "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 pb-10">
      <PageIntro
        title={t("title", { name: supplier.name })}
        description={t("subtitle")}
      />

      {/* 1. Payable to this supplier */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-primary shrink-0" />
            <CardTitle className="text-base">{t("payableTitle")}</CardTitle>
          </div>
          {canEdit && payable.outstanding > 0 ? (
            <RecordSupplierPaymentDialog
              supplierId={supplier.id}
              currentBalance={payable.outstanding}
              trigger={
                <Button size="sm" className="min-h-10 sm:min-h-9">
                  {t("recordPayment")}
                </Button>
              }
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-muted-foreground">{t("outstandingLabel")}</span>
            <span className={cn("text-xl font-bold tabular-nums", payable.outstanding > 0 ? "text-amber-700 dark:text-amber-300" : "text-primary")}>
              {formatCurrency(payable.outstanding)}
            </span>
          </div>
          {payable.oldestUnpaidDate ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{t("oldestUnpaid", { date: shortDayMon(payable.oldestUnpaidDate), count: payable.unpaidCount })}</span>
              {payable.isOverdue ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 font-semibold text-destructive">
                  <AlertTriangle className="h-3 w-3" />
                  {t("overdueDays", { days: payable.overdueDays })}
                </span>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t("noUnpaidBills")}</p>
          )}
        </CardContent>
      </Card>

      {/* 2. Return / expiring stock from this supplier */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
            <CardTitle className="text-base">
              {t("expiringTitle", { count: expiring.items.length })}
            </CardTitle>
          </div>
          {canEdit && expiring.items.length > 0 ? (
            <Button
              size="sm"
              variant="outline"
              render={<Link href={`/dashboard/suppliers/return?supplier=${supplier.id}`} />}
              nativeButton={false}
              className="min-h-10 sm:min-h-9 gap-1.5"
            >
              <Undo2 className="h-4 w-4" />
              {t("returnButton")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {expiring.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noExpiring")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pb-1">
                <span className="tabular-nums">{t("totalUnits", { qty: expiring.totalQty })}</span>
                {canSeeCost && expiring.totalCostValue !== null ? (
                  <span className="font-semibold text-foreground tabular-nums">
                    {t("costValue", { amount: formatCurrency(expiring.totalCostValue) })}
                  </span>
                ) : null}
              </div>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {expiring.items.map((item) => (
                  <li key={item.batchId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{item.medicineName}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {item.batchNo ? `${item.batchNo} · ` : ""}
                        {shortExpMmYy(item.expiryDate)}{" "}
                        <span className={cn("font-semibold", item.daysLeft < 0 ? "text-destructive" : "text-amber-700 dark:text-amber-300")}>
                          ({item.daysLeft < 0 ? t("expiredBadge") : t("daysLeft", { days: item.daysLeft })})
                        </span>
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold">{item.quantity}</p>
                      {canSeeCost && item.costValue !== null ? (
                        <p className="text-xs text-muted-foreground">{formatCurrency(item.costValue)}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      {/* 3. Not selling (60+ days) */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <PackageX className="h-4 w-4 text-muted-foreground shrink-0" />
            <CardTitle className="text-base">
              {t("notSellingTitle", { count: deadStock.items.length })}
            </CardTitle>
          </div>
          {canSeeCost && deadStock.totalCostValue !== null ? (
            <span className="text-xs font-semibold tabular-nums">
              {t("costValue", { amount: formatCurrency(deadStock.totalCostValue) })}
            </span>
          ) : null}
        </CardHeader>
        <CardContent>
          {deadStock.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noNotSelling")}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {deadStock.items.slice(0, 20).map((item) => (
                <li key={item.medicineId} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate font-medium">{item.medicineName}</span>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-semibold">
                      {item.quantityOnHand} {item.unitLabel}
                    </span>
                    {canSeeCost && item.costValue !== null ? (
                      <span className="block text-xs text-muted-foreground">{formatCurrency(item.costValue)}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 4. Order from him */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-primary shrink-0" />
            <CardTitle className="text-base">
              {t("orderTitle", { count: orderItems.length })}
            </CardTitle>
          </div>
          {orderItems.length > 0 ? (
            <Button
              size="sm"
              render={
                <a
                  href={buildWhatsAppShareUrl(supplier.phone ?? "", whatsappText)}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
              nativeButton={false}
              className="min-h-10 sm:min-h-9 gap-1.5"
            >
              <WhatsAppIcon className="h-4 w-4" />
              {t("shareOrderWhatsapp")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {orderItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noOrderItems")}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {orderItems.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("inStockShort", { qty: item.onHand, unit: item.unitLabel })}
                      {canSeeCost && item.rate !== null ? ` · ${t("lastRateShort", { rate: formatCurrency(item.rate) })}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-primary tabular-nums">
                    +{item.suggestedQty} {item.unitLabel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
