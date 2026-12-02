import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { CompanyCount } from "@/lib/company-names";

/** Tallies company names (blank ones skipped), most used first. */
export function tallyCompanies(rows: { company: string | null }[]): CompanyCount[] {
  // Per tidied name: total count, and the most used exact stored text (what saves reuse, see storedSpelling).
  const byName = new Map<string, { count: number; raw: Map<string, number> }>();
  for (const r of rows) {
    const name = (r.company ?? "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const e = byName.get(name) ?? { count: 0, raw: new Map<string, number>() };
    e.count++;
    e.raw.set(r.company as string, (e.raw.get(r.company as string) ?? 0) + 1);
    byName.set(name, e);
  }
  return [...byName]
    .map(([name, e]) => ({ name, count: e.count, stored: [...e.raw].sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * This store's company names with how many medicines use each. `excludeMedicineId`: leave one medicine out (an edit
 * must not count the row being edited, or its own old spelling would win and a correction could never be saved).
 */
export async function loadStoreCompanies(supabase: SupabaseClient, storeId: number, excludeMedicineId?: number): Promise<CompanyCount[]> {
  const { data } = await fetchAllRows<{ id: number; company: string | null }>((from, to) =>
    supabase.from("medicines").select("id, company").eq("store_id", storeId).not("company", "is", null).order("id").range(from, to),
  );
  return tallyCompanies(excludeMedicineId ? data.filter((r) => r.id !== excludeMedicineId) : data);
}
