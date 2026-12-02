"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, requireInventoryEditor } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { loadStoreCompanies } from "@/lib/store-companies";
import { cleanCompanyName, type CompanyCount } from "@/lib/company-names";

/** This store's company names with how many medicines use each (for suggestions and the tidy-up tool). */
export async function getStoreCompanyNames(): Promise<CompanyCount[]> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return [];
  const supabase = await createClient();
  return loadStoreCompanies(supabase, profile.store_id);
}

const mergeSchema = z.object({
  from: z.array(z.string().trim().min(1).max(200)).min(1).max(50),
  to: z.string().trim().min(1).max(200),
});

export type MergeCompaniesResult = { error?: string; updated?: number };

/**
 * Renames every medicine of this store whose company is one of `from` to `to` (one company, one spelling, so the
 * company-wise report stops splitting it). Owner / pharmacist only. Only the company text changes: stock, prices and
 * bills are untouched. Audit-logged with the names and the count.
 */
export async function mergeCompanyNames(input: { from: string[]; to: string }): Promise<MergeCompaniesResult> {
  const parsed = mergeSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const editor = await requireInventoryEditor();
  if (!editor?.store_id) return { error: "notAllowed" };
  const storeId = editor.store_id;

  const to = cleanCompanyName(parsed.data.to);
  const from = [...new Set(parsed.data.from)].filter((name) => name !== to);
  if (from.length === 0) return { updated: 0 };

  const supabase = await createClient();
  // Match on the TIDIED stored value, not the raw text: the names shown are trimmed / single-spaced, but a stored value
  // can carry stray spaces (live: "Himalaya Nutravedics " with 32 medicines), which an exact match would silently
  // skip. The target's own untidy copies are tidied too. Updated by id, in chunks.
  const fromSet = new Set(from);
  const { data: rows, error: readError } = await fetchAllRows<{ id: number; company: string | null }>((a, b) =>
    supabase.from("medicines").select("id, company").eq("store_id", storeId).not("company", "is", null).order("id").range(a, b),
  );
  if (readError) return { error: "saveFailed" };
  const ids = rows
    .filter((r) => {
      const clean = cleanCompanyName(r.company ?? "");
      return r.company !== to && (fromSet.has(clean) || clean === to);
    })
    .map((r) => r.id);
  let updated = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("medicines")
      .update({ company: to })
      .eq("store_id", storeId)
      .in("id", ids.slice(i, i + 200))
      .select("id");
    if (error) return updated > 0 ? { error: "saveFailed", updated } : { error: "saveFailed" };
    updated += data?.length ?? 0;
  }
  await logAuditEvent({
    actorId: editor.id,
    storeId,
    action: "inventory.companies_merged",
    targetId: to,
    details: { from, to, medicines: updated },
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  return { updated };
}
