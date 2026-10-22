import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { narcoticsBalance, periodRange } from "@/lib/compliance";
import { PeriodPicker } from "../compliance-ui";
import { NarcoticsClient, type NarcoticMedicine } from "./narcotics-client";

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
type SaleLine = {
  id: number;
  quantity: number;
  free_quantity: number | null;
  medicine_id: number;
  medicine_batches: { batch_no: string } | null;
  sales: { id: number; sale_number: string; sale_date: string; doctor_name: string | null; doctor_reg_no: string | null; customers: { name: string; phone: string | null } | null };
};
type ReturnLine = { medicine_id: number; quantity: number; sale_returns: { return_date: string } };
type PurchaseLine = {
  id: number;
  quantity: number;
  free_quantity: number | null;
  medicine_id: number;
  medicine_batches: { batch_no: string } | null;
  purchases: { id: number; invoice_number: string | null; purchase_date: string; suppliers: { name: string } | null };
};

export default async function NarcoticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("Compliance");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const period = periodRange(sp, 30);

  const header = (
    <>
      <PageIntro title={t("narcotics")} description={t("narcoticsDesc")} />
      <PeriodPicker fromKey={period.fromKey} toKey={period.toKey} days={period.days} custom={period.custom} />
    </>
  );
  if (!profile?.store_id) return <div className="flex flex-col gap-4">{header}</div>;

  const storeId = profile.store_id;
  const supabase = await createClient();
  const { data: meds, error: medErr } = await supabase
    .from("medicines")
    .select("id, name, drug_schedule, unit_label, medicine_batches(quantity_on_hand)")
    .eq("store_id", storeId)
    .in("drug_schedule", ["X", "NDPS"])
    .order("name");

  if (medErr) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p>
      </div>
    );
  }

  const ids = (meds ?? []).map((m) => m.id as number);
  let sales: SaleLine[] = [];
  let purchases: PurchaseLine[] = [];
  let returned: ReturnLine[] = [];
  let failed = false;
  if (ids.length > 0) {
    const [s, p, r] = await Promise.all([
      fetchAllRows<SaleLine>(
        (from, to) =>
          supabase
            .from("sale_items")
            .select("id, quantity, free_quantity, medicine_id, medicine_batches(batch_no), sales!inner(id, sale_number, sale_date, doctor_name, doctor_reg_no, customers(name, phone))")
            .in("medicine_id", ids)
            .eq("sales.store_id", storeId)
            .eq("sales.status", "completed")
            .gte("sales.sale_date", period.fromIso)
            .order("id")
            .range(from, to) as unknown as Page<SaleLine>,
      ),
      fetchAllRows<PurchaseLine>(
        (from, to) =>
          supabase
            .from("purchase_items")
            .select("id, quantity, free_quantity, medicine_id, medicine_batches(batch_no), purchases!inner(id, invoice_number, purchase_date, suppliers(name))")
            .in("medicine_id", ids)
            .eq("purchases.store_id", storeId)
            .gte("purchases.purchase_date", period.fromKey)
            .order("id")
            .range(from, to) as unknown as Page<PurchaseLine>,
      ),
      fetchAllRows<ReturnLine>(
        (from, to) =>
          supabase
            .from("sale_return_items")
            .select("medicine_id, quantity, sale_returns!inner(return_date, store_id)")
            .in("medicine_id", ids)
            .eq("sale_returns.store_id", storeId)
            .gte("sale_returns.return_date", period.fromIso)
            .order("id")
            .range(from, to) as unknown as Page<ReturnLine>,
      ),
    ]);
    returned = r.data;
    sales = s.data;
    purchases = p.data;
    failed = !!s.error || !!p.error || !!r.error;
  }

  const q = (r: { quantity: number; free_quantity: number | null }) => Number(r.quantity) + Number(r.free_quantity ?? 0);

  const rows: NarcoticMedicine[] = (meds ?? []).map((m) => {
    const mySales = sales.filter((x) => x.medicine_id === m.id);
    const myBuys = purchases.filter((x) => x.medicine_id === m.id);
    const myReturns = returned.filter((x) => x.medicine_id === m.id);
    const returnedSince = myReturns.reduce((a, x) => a + Number(x.quantity), 0);
    const returnedIn = myReturns.filter((x) => x.sale_returns.return_date <= period.toIso).reduce((a, x) => a + Number(x.quantity), 0);
    const salesIn = mySales.filter((x) => x.sales.sale_date <= period.toIso);
    const buysIn = myBuys.filter((x) => x.purchases.purchase_date <= period.toKey);
    const stock = ((m.medicine_batches as { quantity_on_hand: number }[] | null) ?? []).reduce((a, b) => a + Number(b.quantity_on_hand), 0);
    const bal = narcoticsBalance({
      currentStock: stock,
      receivedSinceStart: myBuys.reduce((a, x) => a + q(x), 0),
      soldSinceStart: mySales.reduce((a, x) => a + q(x), 0) - returnedSince,
      receivedInPeriod: buysIn.reduce((a, x) => a + q(x), 0),
      soldInPeriod: salesIn.reduce((a, x) => a + q(x), 0) - returnedIn,
    });
    return {
      id: m.id as number,
      name: m.name as string,
      schedule: m.drug_schedule as string,
      unit: m.unit_label as string,
      currentStock: stock,
      ...bal,
      saleLines: salesIn
        .sort((a, b) => (a.sales.sale_date < b.sales.sale_date ? -1 : 1))
        .map((x) => ({
          id: x.id,
          saleId: x.sales.id,
          saleNumber: x.sales.sale_number,
          date: x.sales.sale_date,
          customer: x.sales.customers?.name ?? null,
          phone: x.sales.customers?.phone ?? null,
          batchNo: x.medicine_batches?.batch_no ?? null,
          qty: q(x),
          doctor: x.sales.doctor_name,
          doctorReg: x.sales.doctor_reg_no,
        })),
      buyLines: buysIn
        .sort((a, b) => (a.purchases.purchase_date < b.purchases.purchase_date ? -1 : 1))
        .map((x) => ({
          id: x.id,
          date: x.purchases.purchase_date,
          invoice: x.purchases.invoice_number,
          supplier: x.purchases.suppliers?.name ?? null,
          batchNo: x.medicine_batches?.batch_no ?? null,
          qty: q(x),
        })),
    };
  });

  return (
    <div className="flex flex-col gap-4">
      {header}
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <NarcoticsClient rows={rows} storeName={profile.store?.name ?? ""} fromKey={period.fromKey} toKey={period.toKey} />
    </div>
  );
}
