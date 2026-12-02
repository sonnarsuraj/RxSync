import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { todayKeyIST } from "@/lib/date-utils";
import { istDaysAgoStart } from "@/lib/stock-insights";
import { buildCandidates, NON_MOVING_DAYS } from "@/lib/supplier-return";
import { fetchAllParallel } from "../../insights/_shared/fetch";
import { loadStockBatches } from "../../insights/_shared/stock-data";
import { SupplierReturnForm } from "./supplier-return-form";

type Page<T> = { data: T[] | null; error: { message: string } | null };
type Count = { count: number | null; error: { message: string } | null };
type MedRow = { id: number; name: string; company: string | null; gst_percent: number | null };
type PurchaseLine = { batch_id: number | null; medicine_id: number; purchases: { supplier_id: number | null } | null };

// Return to Supplier: every batch in stock, grouped Expired / Near expiry / Not selling / Other, so the store can send
// a supplier everything at once and get ONE credit note (create_supplier_return). Works for opening stock too.
export default async function SupplierReturnPage({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  const t = await getTranslations("SupplierReturn");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) redirect("/dashboard/suppliers");
  const storeId = profile.store_id;
  const supabase = await createClient();
  const soldSince = istDaysAgoStart(NON_MOVING_DAYS).toISOString();

  const medBase = (opts?: { count: "exact"; head: true }) =>
    supabase.from("medicines").select("id, name, company, gst_percent", opts).eq("store_id", storeId);
  const soldBase = (opts?: { count: "exact"; head: true }) =>
    supabase
      .from("sale_items")
      .select("id, medicine_id, sales!inner(sale_date, status, store_id)", opts)
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", soldSince);

  const [suppliersRes, medsRes, batchesRes, soldRes, purRes] = await Promise.all([
    supabase.from("suppliers").select("id, name").eq("store_id", storeId).order("name").returns<{ id: number; name: string }[]>(),
    fetchAllParallel<MedRow>(
      () => medBase({ count: "exact", head: true }) as unknown as PromiseLike<Count>,
      (from, to) => medBase().order("id").range(from, to) as unknown as PromiseLike<Page<MedRow>>,
    ),
    loadStockBatches(supabase, storeId, true),
    fetchAllParallel<{ medicine_id: number }>(
      () => soldBase({ count: "exact", head: true }) as unknown as PromiseLike<Count>,
      (from, to) => soldBase().order("id").range(from, to) as unknown as PromiseLike<Page<{ medicine_id: number }>>,
    ),
    // Newest first: the first row seen for a batch / medicine is where it came from most recently.
    fetchAllRows<PurchaseLine>(
      (from, to) =>
        supabase
          .from("purchase_items")
          .select("batch_id, medicine_id, purchases!inner(supplier_id, store_id)")
          .eq("purchases.store_id", storeId)
          .order("id", { ascending: false })
          .range(from, to)
          .returns<PurchaseLine[]>(),
      { maxRows: 50_000 },
    ),
  ]);

  const supplierByBatch = new Map<number, number>();
  const lastSupplierByMedicine = new Map<number, number>();
  for (const p of purRes.data) {
    const sid = p.purchases?.supplier_id;
    if (!sid) continue;
    if (p.batch_id && !supplierByBatch.has(p.batch_id)) supplierByBatch.set(p.batch_id, sid);
    if (!lastSupplierByMedicine.has(p.medicine_id)) lastSupplierByMedicine.set(p.medicine_id, sid);
  }

  const candidates = buildCandidates({
    today: todayKeyIST(),
    batches: batchesRes.data,
    medicines: new Map(medsRes.data.map((m) => [m.id, { name: m.name, gst: Number(m.gst_percent ?? 0), company: m.company }])),
    soldMedicineIds: new Set(soldRes.data.map((s) => s.medicine_id)),
    supplierByBatch,
    lastSupplierByMedicine,
  });
  const failed = !!(suppliersRes.error || medsRes.error || batchesRes.error || soldRes.error || purRes.error);
  const suppliers = suppliersRes.data ?? [];
  const wanted = Number(sp.supplier);
  const initialSupplierId = suppliers.some((s) => s.id === wanted) ? wanted : null;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4">
      <PageIntro title={t("title")} description={t("subtitle")} />
      {failed ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("loadFailed")}
        </p>
      ) : null}
      <SupplierReturnForm suppliers={suppliers} candidates={candidates} initialSupplierId={initialSupplierId} />
    </div>
  );
}
