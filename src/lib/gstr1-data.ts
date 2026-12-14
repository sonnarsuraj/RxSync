import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { buildGstr1, filingPeriodRange, type FilingPeriod, type Gstr1, type Gstr1Return, type Gstr1Sale } from "@/lib/gstr1";

/**
 * Loads one store's bills + credit notes for a filing period and builds the GSTR-1 tables (lib/gstr1.ts).
 *
 * - Always the signed-in user's OWN store. A platform admin has no store and gets an error: their RLS sees every
 *   store, and the old export, which skipped the store filter in that case, mixed all stores into one return.
 * - Every list is paged (fetchAllRows): PostgREST stops at 1000 rows, a busy pharmacy bills more than that a month.
 * - Any failed read throws. A return with missing bills is worse than no return.
 */
/** A reason to show the user, with the HTTP status the workbook route answers with. */
export class Gstr1Error extends Error {
  constructor(message: string, readonly status: 400 | 403 | 500 = 403) {
    super(message);
  }
}

type SaleRow = Omit<Gstr1Sale, "customer" | "lines" | "arrived_late"> & {
  source: string | null;
  updated_at: string;
  customers: { name: string | null; gst_number: string | null } | null;
  sale_items:
    | { quantity: number; free_quantity: number | null; unit_price: number; discount_percent: number | null; gst_percent: number | null; medicines: { name: string | null; hsn_code: string | null } | null }[]
    | null;
};
type ReturnRow = {
  id: number;
  return_number: string;
  return_date: string;
  total_refund: number;
  sales: { igst_amount: number | null; customers: { name: string | null; gst_number: string | null } | null } | null;
  sale_return_items:
    | { quantity: number; refund_amount: number; medicines: { name: string | null; hsn_code: string | null } | null; sale_items: { gst_percent: number | null } | null }[]
    | null;
};

export async function loadGstr1(period: FilingPeriod): Promise<{ gstr1: Gstr1; storeName: string }> {
  const profile = await getCurrentProfile();
  if (!profile || !canViewPurchaseCost(profile.role)) throw new Gstr1Error("Not authorized to export GST returns.");
  if (!profile.store_id) throw new Gstr1Error("GST returns are exported from inside a store.");
  const range = filingPeriodRange(period);
  if (!range) throw new Gstr1Error("Invalid filing period.", 400);
  const storeId = profile.store_id;
  const supabase = await createClient();
  const startIso = range.start.toISOString();
  const endIso = range.end.toISOString();

  const [storeRes, salesRes, returnsRes] = await Promise.all([
    supabase.from("stores").select("name, gstin").eq("id", storeId).maybeSingle<{ name: string; gstin: string | null }>(),
    fetchAllRows<SaleRow>(
      (from, to) =>
        supabase
          .from("sales")
          .select(
            "id, sale_number, sale_date, status, source, updated_at, subtotal, cgst_amount, sgst_amount, igst_amount, total, customers(name, gst_number), sale_items(quantity, free_quantity, unit_price, discount_percent, gst_percent, medicines(name, hsn_code))",
          )
          .eq("store_id", storeId)
          .in("status", ["completed", "cancelled"])
          .gte("sale_date", startIso)
          .lt("sale_date", endIso)
          .order("sale_date")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: SaleRow[] | null; error: { message: string } | null }>,
      { pageSize: 500 },
    ),
    fetchAllRows<ReturnRow>(
      (from, to) =>
        supabase
          .from("sale_returns")
          .select(
            "id, return_number, return_date, total_refund, sales(igst_amount, customers(name, gst_number)), sale_return_items(quantity, refund_amount, medicines(name, hsn_code), sale_items(gst_percent))",
          )
          .eq("store_id", storeId)
          .gte("return_date", startIso)
          .lt("return_date", endIso)
          .order("return_date")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: ReturnRow[] | null; error: { message: string } | null }>,
      { pageSize: 500 },
    ),
  ]);
  if (storeRes.error || !storeRes.data) throw new Gstr1Error("Could not read the store.", 500);
  if (salesRes.error) throw new Gstr1Error("Could not read all bills for this period. Please try again.", 500);
  if (returnsRes.error) throw new Gstr1Error("Could not read all credit notes for this period. Please try again.", 500);

  const sales: Gstr1Sale[] = salesRes.data.map((s) => ({
    id: s.id,
    sale_number: s.sale_number,
    sale_date: s.sale_date,
    status: s.status,
    subtotal: s.subtotal,
    cgst_amount: s.cgst_amount,
    sgst_amount: s.sgst_amount,
    igst_amount: s.igst_amount,
    total: s.total,
    customer: s.customers,
    // create_offline_sale stamps updated_at when the bill arrives; later than the period end = late.
    arrived_late: s.source === "desktop_offline" && Date.parse(s.updated_at) >= Date.parse(endIso),
    lines: (s.sale_items ?? []).map((l) => ({
      medicine_name: l.medicines?.name ?? null,
      hsn_code: l.medicines?.hsn_code ?? null,
      quantity: l.quantity,
      free_quantity: l.free_quantity,
      unit_price: l.unit_price,
      discount_percent: l.discount_percent,
      gst_percent: l.gst_percent,
    })),
  }));
  const returns: Gstr1Return[] = returnsRes.data.map((r) => ({
    id: r.id,
    return_number: r.return_number,
    return_date: r.return_date,
    total_refund: r.total_refund,
    sale: r.sales ? { igst_amount: r.sales.igst_amount, customer: r.sales.customers } : null,
    lines: (r.sale_return_items ?? []).map((l) => ({
      medicine_name: l.medicines?.name ?? null,
      hsn_code: l.medicines?.hsn_code ?? null,
      quantity: l.quantity,
      refund_amount: l.refund_amount,
      gst_percent: l.sale_items?.gst_percent ?? null,
    })),
  }));

  return {
    gstr1: buildGstr1({ period: { label: range.label, fp: range.fp, key: range.key }, storeGstin: storeRes.data.gstin, sales, returns }),
    storeName: storeRes.data.name,
  };
}
