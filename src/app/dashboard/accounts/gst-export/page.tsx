import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { addMonths, currentMonthKeyIST, isMonthKey, monthRangeIST } from "@/lib/month-utils";
import { buildSummary, creditNotesByRate, netOfCreditNotes, purchaseRegisterRows, purchaseTotals, purchasesByRate, salesByRate, salesRegisterRows, salesTotals, type PurchaseHeader, type PurchaseLine, type SaleHeader, type SaleLine } from "@/lib/gst-summary";
import { GstExportClient } from "./client";

type SaleRow = SaleHeader & { sale_items: Omit<SaleLine, "sale_id">[] | null };
type PurchaseRow = PurchaseHeader & { purchase_items: Omit<PurchaseLine, "purchase_id">[] | null };

export default async function GstExportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const t = await getTranslations("Accounts");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return <PageIntro title={t("gstExport")} description={t("loadFailed")} />;
  const storeId = profile.store_id;
  const supabase = await createClient();

  const thisMonth = currentMonthKeyIST();
  const month = isMonthKey(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const { start, end } = monthRangeIST(month);
  const firstDay = `${month}-01`;
  const nextFirstDay = `${addMonths(month, 1)}-01`;

  type CreditRow = { refund_amount: number; sale_items: { gst_percent: number | null; sales: { igst_amount: number | null } | null } | null };
  const [salesRes, purchRes, creditRes] = await Promise.all([
    fetchAllRows<SaleRow>((from, to) =>
      supabase
        .from("sales")
        .select("id, sale_number, sale_date, subtotal, cgst_amount, sgst_amount, igst_amount, round_off, total, payment_mode, cash_portion, customers(name, gst_number), sale_items(quantity, unit_price, discount_percent, gst_percent)")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", start.toISOString())
        .lt("sale_date", end.toISOString())
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: SaleRow[] | null; error: { message: string } | null }>,
    ),
    fetchAllRows<PurchaseRow>((from, to) =>
      supabase
        .from("purchases")
        .select("id, invoice_number, purchase_date, subtotal, cgst_amount, sgst_amount, total, is_gst_inclusive, suppliers(name, gst_no), purchase_items(quantity, unit_cost, discount_percent, scheme_percent, gst_percent)")
        .eq("store_id", storeId)
        .gte("purchase_date", firstDay)
        .lt("purchase_date", nextFirstDay)
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: PurchaseRow[] | null; error: { message: string } | null }>,
    ),
    fetchAllRows<CreditRow>((from, to) =>
      supabase
        .from("sale_return_items")
        .select("refund_amount, sale_items(gst_percent, sales(igst_amount)), sale_returns!inner(store_id, return_date)")
        .eq("sale_returns.store_id", storeId)
        .gte("sale_returns.return_date", start.toISOString())
        .lt("sale_returns.return_date", end.toISOString())
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: CreditRow[] | null; error: { message: string } | null }>,
    ),
  ]);

  const sales: SaleHeader[] = salesRes.data;
  const saleLines: SaleLine[] = salesRes.data.flatMap((s) => (s.sale_items ?? []).map((l) => ({ ...l, sale_id: s.id })));
  const purchases: PurchaseHeader[] = purchRes.data;
  const purchaseLines: PurchaseLine[] = purchRes.data.flatMap((p) => (p.purchase_items ?? []).map((l) => ({ ...l, purchase_id: p.id })));
  // Credit notes (sale returns) take their tax back, so the summary is net of them.
  const credits = creditNotesByRate(
    creditRes.data.map((c) => ({ refund_amount: c.refund_amount, gst_percent: c.sale_items?.gst_percent ?? 0, igst: Number(c.sale_items?.sales?.igst_amount ?? 0) > 0 })),
  );
  const summary = buildSummary(netOfCreditNotes(salesByRate(sales, saleLines), credits), purchasesByRate(purchases, purchaseLines));

  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("gstExport")} description={t("gstExportDesc")} />
      {salesRes.error || purchRes.error || creditRes.error ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p>
      ) : null}
      <GstExportClient month={month} maxMonth={thisMonth} storeName={profile.store?.name ?? ""} salesRows={salesRegisterRows(sales)} purchaseRows={purchaseRegisterRows(purchases)} salesTotals={salesTotals(sales)} purchaseTotals={purchaseTotals(purchases)} summary={summary} />
    </div>
  );
}
