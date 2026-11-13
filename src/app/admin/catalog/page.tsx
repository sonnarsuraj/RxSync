import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CatalogClient, type MedicineRecord } from "./catalog-client";
import { CommunityEntries, type CommunityEntry } from "./community-entries";

export default async function AdminCatalogPage() {
  const supabase = await createClient();

  const TABLE_ROW_LIMIT = 5000;

  const { count: totalSKUs } = await supabase
    .from("medicines")
    .select("id", { count: "exact", head: true });

  const { data: rawMedicines } = await supabase
    .from("medicines")
    .select(`
      id,
      name,
      generic_name,
      company,
      category,
      hsn_code,
      gst_percent,
      pack_size,
      unit_label,
      selling_price,
      barcode,
      stores (name)
    `)
    .order("name", { ascending: true })
    .limit(TABLE_ROW_LIMIT)
    .returns<MedicineRecord[]>();

  const medicines = rawMedicines || [];

  // Medicines stores added to the shared catalog (published once two different stores added them). Read with the service
  // role: hidden rows are invisible to everyone else, including this page's normal session.
  const admin = createAdminClient();
  const [{ data: communityRows }, { count: communityTotal }] = await Promise.all([
    admin
      .from("drug_reference_catalog")
      .select("id, name, company, generic_name, category, store_count, hidden, created_at")
      .eq("source", "community")
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<CommunityEntry[]>(),
    admin.from("drug_reference_catalog").select("id", { count: "exact", head: true }).eq("source", "community").eq("hidden", false),
  ]);
  const isTruncated = (totalSKUs ?? 0) > medicines.length;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Master Drug Catalog"
        description="Platform-wide medicine repository, manufacturer distribution, and GST slab breakdown."
      />

      <CommunityEntries entries={communityRows ?? []} total={communityTotal ?? 0} />

      <CatalogClient
        medicines={medicines}
        totalSKUs={totalSKUs ?? medicines.length}
        isTruncated={isTruncated}
        tableRowLimit={TABLE_ROW_LIMIT}
      />
    </div>
  );
}
