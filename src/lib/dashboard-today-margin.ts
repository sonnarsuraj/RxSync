import "server-only";
import { cache } from "react";
import { computeLineGst } from "@/lib/gst-calculations";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type Line = {
  batch_id: number | null;
  quantity: number;
  free_quantity: number;
  unit_price: number;
  discount_percent: number;
  gst_percent: number;
  sales: { sale_date: string };
};

export type TodayMargin = { profit: number; taxable: number; pct: number };

const CHUNK = 200;

/**
 * Today's estimated gross margin: selling price before GST minus what the stock cost (paid + free units), the same
 * arithmetic as the Gross Profit page. null (show nothing) rather than a flattering number when any sold batch has no
 * recorded cost, when nothing was sold, or for a role that may not see purchase prices (v_medicine_batches masks the
 * cost to null for them). Cached per request: the phone and desktop dashboards render on the same page and share it.
 */
export const loadTodayMargin = cache(async (storeId: number, startOfTodayISO: string): Promise<TodayMargin | null> => {
  const supabase = await createClient();
  const { data: lines, error } = await fetchAllRows((from, to) =>
    supabase
      .from("sale_items")
      .select("id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, store_id)")
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", startOfTodayISO)
      .order("id")
      .range(from, to),
  );
  if (error || lines.length === 0) return null;
  const rows = lines as unknown as Line[];

  const batchIds = [...new Set(rows.map((r) => r.batch_id).filter((id): id is number => id !== null))];
  const cost = new Map<number, number>();
  for (let i = 0; i < batchIds.length; i += CHUNK) {
    const { data } = await supabase
      .from("v_medicine_batches")
      .select("id, purchase_price")
      .in("id", batchIds.slice(i, i + CHUNK))
      .returns<{ id: number; purchase_price: number | null }[]>();
    for (const b of data ?? []) if (b.purchase_price !== null) cost.set(b.id, Number(b.purchase_price));
  }
  if (rows.some((r) => r.batch_id === null || !cost.has(r.batch_id))) return null;

  let taxable = 0;
  let cogs = 0;
  for (const r of rows) {
    taxable += computeLineGst(r, r.sales.sale_date).lineTaxable;
    cogs += (r.quantity + r.free_quantity) * (cost.get(r.batch_id as number) ?? 0);
  }
  if (!(taxable > 0)) return null;
  const profit = Math.round((taxable - cogs) * 100) / 100;
  return { profit, taxable: Math.round(taxable * 100) / 100, pct: Math.round((profit / taxable) * 1000) / 10 };
});
