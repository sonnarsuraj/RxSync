import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { CatalogClient } from "./catalog-client";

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
    .limit(TABLE_ROW_LIMIT);

  const medicines = rawMedicines || [];
  const isTruncated = (totalSKUs ?? 0) > medicines.length;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Master Drug Catalog"
        description="Platform-wide medicine repository, manufacturer distribution, and GST slab breakdown."
      />

      <CatalogClient
        medicines={medicines as any}
        totalSKUs={totalSKUs ?? medicines.length}
        isTruncated={isTruncated}
        tableRowLimit={TABLE_ROW_LIMIT}
      />
    </div>
  );
}
