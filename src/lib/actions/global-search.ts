"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import {
  billHref,
  customerHref,
  ilikePattern,
  medicineHref,
  normalizeQuery,
  phoneDigits,
  rankResults,
  SEARCH_LIMIT_PER_GROUP,
  SEARCH_MIN_CHARS,
  supplierHref,
  type SearchGroup,
  type SearchResult,
} from "@/lib/global-search";

export type GlobalSearchResponse =
  | { success: true; groups: Record<SearchGroup, SearchResult[]> }
  | { success: false; error: "notAuthenticated" | "invalidInput" | "failed" };

const inputSchema = z.object({ query: z.string().max(200) });

/** Searches medicines, customers, suppliers and bill numbers of the signed-in user's own store (max 5 per group). */
export async function globalSearch(input: { query: string }): Promise<GlobalSearchResponse> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { success: false, error: "notAuthenticated" };

  const q = normalizeQuery(parsed.data.query);
  const empty: Record<SearchGroup, SearchResult[]> = { medicines: [], customers: [], suppliers: [], bills: [] };
  if (q.length < SEARCH_MIN_CHARS) return { success: true, groups: empty };

  const storeId = profile.store_id;
  const pat = ilikePattern(q);
  const digits = phoneDigits(q);
  const supabase = await createClient();
  // Fetch a few more than shown so ranking has something to choose from.
  const fetchLimit = SEARCH_LIMIT_PER_GROUP * 3;

  const customerFilter = digits ? `name.ilike.${pat},phone.ilike.%${digits}%` : `name.ilike.${pat}`;
  const supplierFilter = digits ? `name.ilike.${pat},phone.ilike.%${digits}%` : `name.ilike.${pat}`;

  const [meds, custs, supps, bills] = await Promise.all([
    supabase
      .from("medicines")
      .select("id, name, company")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .or(`name.ilike.${pat},generic_name.ilike.${pat}`)
      .order("name")
      .limit(fetchLimit),
    supabase.from("customers").select("id, name, phone").eq("store_id", storeId).or(customerFilter).order("name").limit(fetchLimit),
    supabase.from("suppliers").select("id, name, phone").eq("store_id", storeId).or(supplierFilter).order("name").limit(fetchLimit),
    supabase
      .from("sales")
      .select("id, sale_number, total, customers(name)")
      .eq("store_id", storeId)
      .ilike("sale_number", pat)
      .order("sale_date", { ascending: false })
      .limit(fetchLimit),
  ]);

  if (meds.error && custs.error && supps.error && bills.error) return { success: false, error: "failed" };

  const groups: Record<SearchGroup, SearchResult[]> = {
    medicines: rankResults(
      q,
      (meds.data ?? []).map((m) => ({
        group: "medicines" as const,
        id: m.id as number,
        title: m.name as string,
        subtitle: (m.company as string | null) ?? undefined,
        href: medicineHref(m.name as string),
      })),
    ),
    customers: rankResults(
      q,
      (custs.data ?? []).map((c) => ({
        group: "customers" as const,
        id: c.id as number,
        title: c.name as string,
        subtitle: (c.phone as string | null) ?? undefined,
        href: customerHref(c.id as number),
      })),
    ),
    suppliers: rankResults(
      q,
      (supps.data ?? []).map((s) => ({
        group: "suppliers" as const,
        id: s.id as number,
        title: s.name as string,
        subtitle: (s.phone as string | null) ?? undefined,
        href: supplierHref(s.id as number),
      })),
    ),
    bills: rankResults(
      q,
      ((bills.data ?? []) as unknown as { id: number; sale_number: string; customers: { name: string } | null }[]).map((b) => ({
        group: "bills" as const,
        id: b.id,
        title: b.sale_number,
        subtitle: b.customers?.name ?? undefined,
        href: billHref(b.id),
      })),
    ),
  };
  return { success: true, groups };
}
