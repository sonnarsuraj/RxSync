import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { ExpiredShelf } from "@/components/expired-shelf-alert";

export type ExpiredRow = { batch_id: number; medicine_name: string; batch_no: string | null; quantity_on_hand: number; days_to_expiry: number };

const PREVIEW = 3;
const CHUNK = 200;

/**
 * Pure: expired in-stock batches (days_to_expiry < 0) → the dashboard alert. Most overdue first in the preview.
 * `costById` holds what the role may see; the value is null unless EVERY batch has a cost (never a partial total that
 * looks complete), or when costs were not looked up at all.
 */
export function summarizeExpiredShelf(rows: ExpiredRow[], costById: Map<number, number> | null): ExpiredShelf {
  const expired = rows.filter((r) => Number(r.days_to_expiry) < 0 && Number(r.quantity_on_hand) > 0);
  const units = expired.reduce((sum, r) => sum + Number(r.quantity_on_hand), 0);
  let value: number | null = null;
  if (costById && expired.length > 0 && expired.every((r) => costById.has(r.batch_id))) {
    value = Math.round(expired.reduce((sum, r) => sum + Number(r.quantity_on_hand) * (costById.get(r.batch_id) ?? 0), 0) * 100) / 100;
  }
  const items = [...expired]
    .sort((a, b) => Number(a.days_to_expiry) - Number(b.days_to_expiry) || a.batch_id - b.batch_id)
    .slice(0, PREVIEW)
    .map((r) => ({ batchId: r.batch_id, name: r.medicine_name, batchNo: r.batch_no, daysAgo: -Number(r.days_to_expiry) }));
  return { batches: expired.length, units, value, items };
}

/** Reads this store's expired in-stock batches (and, for roles that may see cost, their cost) for the alert. */
export async function loadExpiredShelf(supabase: SupabaseClient, storeId: number, withCost: boolean): Promise<ExpiredShelf> {
  const { data, error } = await fetchAllRows<ExpiredRow>((from, to) =>
    supabase
      .from("v_expiring_batches")
      .select("batch_id, medicine_name, batch_no, quantity_on_hand, days_to_expiry")
      .eq("store_id", storeId)
      .lt("days_to_expiry", 0)
      .order("batch_id")
      .range(from, to),
  );
  // A failed read shows no alert rather than a wrong one (the expiry report still lists them).
  if (error || data.length === 0) return { batches: 0, units: 0, value: null, items: [] };

  let costById: Map<number, number> | null = null;
  if (withCost) {
    costById = new Map();
    const ids = data.map((r) => r.batch_id);
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data: costs, error: costError } = await supabase
        .from("v_medicine_batches")
        .select("id, purchase_price")
        .eq("store_id", storeId)
        .in("id", ids.slice(i, i + CHUNK))
        .returns<{ id: number; purchase_price: number | null }[]>();
      if (costError) {
        costById = null;
        break;
      }
      for (const c of costs ?? []) if (c.purchase_price !== null) costById.set(c.id, Number(c.purchase_price));
    }
  }
  return summarizeExpiredShelf(data, costById);
}
