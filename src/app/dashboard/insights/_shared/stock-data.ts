import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllParallel } from "./fetch";

export type MedicineRow = {
  id: number;
  name: string;
  company: string | null;
  category: string | null;
  unit_label: string | null;
  selling_price: number;
  is_active: boolean;
};

export type BatchRow = {
  id: number;
  medicine_id: number;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
  mrp: number | null;
  /** Only selected when the role may see purchase prices; the view masks it to null for everyone else anyway. */
  purchase_price?: number | null;
};

/** Every medicine of the store (any number: reads past the 1000-row cap). */
export function loadMedicines(supabase: SupabaseClient, storeId: number) {
  const base = (opts?: { count: "exact"; head: true }) =>
    supabase.from("medicines").select("id, name, company, category, unit_label, selling_price, is_active", opts).eq("store_id", storeId);
  return fetchAllParallel<MedicineRow>(
    () => base({ count: "exact", head: true }) as unknown as PromiseLike<{ count: number | null; error: { message: string } | null }>,
    (from, to) => base().order("id").range(from, to) as unknown as PromiseLike<{ data: MedicineRow[] | null; error: { message: string } | null }>,
  );
}

/**
 * Batches that still have stock. Reads v_medicine_batches (column-level grants hide purchase_price on the raw table;
 * select('*') is refused), and asks for purchase_price only when `withCost`.
 */
export function loadStockBatches(
  supabase: SupabaseClient,
  storeId: number,
  withCost: boolean,
  expiryRange?: { from: string; to: string },
) {
  const cols = `id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp${withCost ? ", purchase_price" : ""}`;
  const base = (opts?: { count: "exact"; head: true }) =>
    (() => {
      const q = supabase.from("v_medicine_batches").select(cols, opts).eq("store_id", storeId).gt("quantity_on_hand", 0);
      return expiryRange ? q.gte("expiry_date", expiryRange.from).lte("expiry_date", expiryRange.to) : q;
    })();
  return fetchAllParallel<BatchRow>(
    () => base({ count: "exact", head: true }) as unknown as PromiseLike<{ count: number | null; error: { message: string } | null }>,
    (from, to) => base().order("id").range(from, to) as unknown as PromiseLike<{ data: BatchRow[] | null; error: { message: string } | null }>,
  );
}

/** id -> purchase price for every batch of the store (zero-stock ones too: old sales point at them). Cost-visible roles only. */
export function loadBatchCosts(supabase: SupabaseClient, storeId: number) {
  const base = (opts?: { count: "exact"; head: true }) =>
    supabase.from("v_medicine_batches").select("id, purchase_price", opts).eq("store_id", storeId);
  return fetchAllParallel<{ id: number; purchase_price: number | null }>(
    () => base({ count: "exact", head: true }) as unknown as PromiseLike<{ count: number | null; error: { message: string } | null }>,
    (from, to) =>
      base().order("id").range(from, to) as unknown as PromiseLike<{ data: { id: number; purchase_price: number | null }[] | null; error: { message: string } | null }>,
  );
}

export type SaleLine = {
  medicine_id: number;
  batch_id: number | null;
  quantity: number;
  free_quantity: number;
  unit_price: number;
  discount_percent: number | null;
  gst_percent: number | null;
  sales: { sale_date: string; total?: number | string; discount_amount?: number | string } | { sale_date: string; total?: number | string; discount_amount?: number | string }[];
};

/** Completed-bill lines since `sinceIso` (the bill's date decides, not the line's created_at). */
export function loadSaleLines(supabase: SupabaseClient, storeId: number, sinceIso: string) {
  const base = (opts?: { count: "exact"; head: true }) =>
    supabase
      .from("sale_items")
      .select("id, medicine_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, store_id, total, discount_amount)", opts)
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", sinceIso);
  return fetchAllParallel<SaleLine>(
    () => base({ count: "exact", head: true }) as unknown as PromiseLike<{ count: number | null; error: { message: string } | null }>,
    (from, to) => base().order("id").range(from, to) as unknown as PromiseLike<{ data: SaleLine[] | null; error: { message: string } | null }>,
  );
}
