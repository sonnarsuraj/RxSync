import { createAdminClient } from "@/lib/supabase/admin";

/**
 * What a store tells the shared drug catalog about a medicine it added: the medicine's IDENTITY only. Never the store's
 * price, stock, batches, barcode or GST (a wrong tax rate from one store must never become everyone's default).
 */
export type CatalogCandidate = {
  name: string;
  company?: string | null;
  generic_name?: string | null;
  category?: string | null;
  pack_size?: number | null;
  unit_label?: string | null;
};

/**
 * Records the medicines in public.catalog_submissions. The database function publishes a medicine into the shared catalog
 * only when two DIFFERENT stores have added it, and enforces the name checks, the dedupe and a daily limit itself.
 *
 * Best effort and silent: contributing must never slow down or fail the store's own save, so errors are only logged.
 * `storeId` must come from the signed-in user's profile on the server, never from the browser.
 */
export async function contributeToCatalog(storeId: number | null | undefined, items: CatalogCandidate[]): Promise<void> {
  if (!storeId || items.length === 0) return;
  try {
    const admin = createAdminClient();
    for (let i = 0; i < items.length; i += 500) {
      const { error } = await admin.rpc("submit_catalog_candidates", {
        p_store_id: storeId,
        p_items: items.slice(i, i + 500),
      });
      if (error) console.error("Catalog contribution failed:", error.message);
    }
  } catch (error) {
    console.error("Catalog contribution failed:", error instanceof Error ? error.message : error);
  }
}
