import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllParallel, chunk } from "../_shared/fetch";

export type SaleLineRow = {
  id: number;
  sale_id: number;
  batch_id: number | null;
  quantity: number;
  free_quantity: number;
  unit_price: number;
  discount_percent: number | null;
  gst_percent: number | null;
  medicines: { name: string; company: string | null; category: string | null } | null;
  sales: { sale_date: string; total: number | string; discount_amount: number | string };
};

/** Every line of every completed bill of the store in [startISO, endISO). Paged past PostgREST's 1000-row cap. */
export async function loadSaleLines(supabase: SupabaseClient, storeId: number, startISO: string, endISO: string) {
  const base = (opts?: { count: "exact"; head: true }) =>
    supabase
      .from("sale_items")
      .select(
        opts
          ? "id, sales!inner(status, store_id, sale_date)"
          : "id, sale_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, medicines(name, company, category), sales!inner(sale_date, status, store_id, total, discount_amount)",
        opts,
      )
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", startISO)
      .lt("sales.sale_date", endISO);
  const res = await fetchAllParallel<SaleLineRow>(
    () => base({ count: "exact", head: true }) as never,
    (from, to) => base().order("id").range(from, to) as never,
  );
  return res;
}

/**
 * Purchase cost per batch (ex-GST), read through v_medicine_batches because medicine_batches.purchase_price is masked
 * for roles without cost visibility (the pages that call this are already gated on canViewPurchaseCost).
 */
export async function loadBatchCosts(supabase: SupabaseClient, batchIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const unique = [...new Set(batchIds)];
  const results = await Promise.all(
    chunk(unique, 150).map((ids) =>
      supabase.from("v_medicine_batches").select("id, purchase_price").in("id", ids).returns<{ id: number; purchase_price: number | null }[]>(),
    ),
  );
  for (const { data } of results) for (const b of data ?? []) if (b.purchase_price !== null) out.set(b.id, Number(b.purchase_price));
  return out;
}

export { chunk };
