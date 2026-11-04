"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { logAuditEvent } from "@/lib/audit";
import { suggestReorderLevel, WINDOW_DAYS } from "@/lib/reorder-suggest";

export type ReorderSuggestion = { medicineId: number; name: string; sold: number; suggested: number };

/** Active medicines with no reorder level that have sold in the last 30 days, with a one-week-cover suggestion. */
export async function getReorderSuggestions(): Promise<{ items: ReorderSuggestion[]; error?: string }> {
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { items: [], error: "notAuthorized" };
  const storeId = profile.store_id;
  const supabase = await createClient();
  const since = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();

  const [meds, lines] = await Promise.all([
    fetchAllRows<{ id: number; name: string }>((from, to) =>
      supabase.from("medicines").select("id, name").eq("store_id", storeId).eq("is_active", true).eq("reorder_level", 0).order("id").range(from, to),
    ),
    fetchAllRows<{ medicine_id: number; quantity: number }>(
      (from, to) =>
        supabase
          .from("sale_items")
          .select("medicine_id, quantity, sales!inner(store_id, status, sale_date)")
          .eq("sales.store_id", storeId)
          .eq("sales.status", "completed")
          .gte("sales.sale_date", since)
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: { medicine_id: number; quantity: number }[] | null; error: { message: string } | null }>,
    ),
  ]);
  if (meds.error || lines.error) return { items: [], error: "loadFailed" };

  const sold = new Map<number, number>();
  for (const l of lines.data) sold.set(l.medicine_id, (sold.get(l.medicine_id) ?? 0) + Number(l.quantity));

  const items: ReorderSuggestion[] = [];
  for (const m of meds.data) {
    const total = sold.get(m.id) ?? 0;
    const suggested = suggestReorderLevel(total);
    if (suggested !== null) items.push({ medicineId: m.id, name: m.name, sold: total, suggested });
  }
  items.sort((a, b) => b.sold - a.sold);
  return { items };
}

/** Saves the chosen levels. Only medicines still at 0 are changed, so a level set meanwhile is never overwritten. */
export async function applyReorderLevels(levels: { medicineId: number; level: number }[]): Promise<{ saved: number; error?: string }> {
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { saved: 0, error: "notAuthorized" };
  const clean = levels
    .filter((l) => Number.isInteger(l.medicineId) && Number.isInteger(l.level) && l.level >= 1 && l.level <= 100000)
    .slice(0, 1000);
  if (clean.length === 0) return { saved: 0, error: "nothingToSave" };

  const supabase = await createClient();
  let saved = 0;
  for (let i = 0; i < clean.length; i += 20) {
    const results = await Promise.all(
      clean.slice(i, i + 20).map((l) =>
        supabase
          .from("medicines")
          .update({ reorder_level: l.level })
          .eq("id", l.medicineId)
          .eq("store_id", profile.store_id as number)
          .eq("reorder_level", 0)
          .select("id"),
      ),
    );
    for (const r of results) if (!r.error && r.data && r.data.length > 0) saved += 1;
  }

  await logAuditEvent({ actorId: profile.id, storeId: profile.store_id, action: "inventory.reorder_levels_set", details: { count: saved } });
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/orders");
  return { saved };
}
