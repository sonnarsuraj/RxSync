import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NewPurchaseForm } from "../new-purchase-form";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { computePurchaseCostStats } from "@/lib/utils";

export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ supplierId?: string; medicineId?: string; scan?: string }>;
}) {
  const { supplierId, medicineId, scan } = await searchParams;
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  if (!profile || !canEditInventory(profile.role)) {
    redirect("/dashboard/purchases");
  }

  const supabase = await createClient();
  const [{ data: suppliers }, { data: medicines }, { data: purchaseCostHistory }, { data: store }] = await Promise.all([
    supabase.from("suppliers").select("id, name, gst_no, phone").order("name"),
    supabase
      .from("medicines")
      .select("id, name, unit_label, gst_percent, secondary_pack_size, secondary_unit_label, barcode, selling_price")
      .eq("is_active", true)
      .order("name"),
    // Every past unit_cost this store has ever paid per medicine, used to
    // flag a line whose entered cost is a likely typo (see the "why" note
    // in new-purchase-form.tsx next to purchaseCostStats).
    supabase.from("purchase_items").select("medicine_id, unit_cost"),
    profile.store_id
      ? supabase.from("stores").select("name, gst_no").eq("id", profile.store_id).maybeSingle<{ name: string; gst_no: string | null }>()
      : Promise.resolve({ data: null }),
  ]);

  const purchaseCostStats = computePurchaseCostStats(purchaseCostHistory ?? []);
  const medicinesWithCostStats = (medicines ?? []).map((medicine) => {
    const stats = purchaseCostStats.get(medicine.id);
    return {
      ...medicine,
      avgPurchaseCost: stats?.avg ?? null,
      purchaseCostStddev: stats?.stddev ?? null,
      purchaseCostSampleCount: stats?.count ?? 0,
    };
  });

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <PageIntro
        title={t("newPurchaseTitle")}
        description={t("newPurchaseSubtitle")}
      />
      <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
        <NewPurchaseForm
          storeId={profile.store_id ?? null}
          suppliers={suppliers ?? []}
          medicines={medicinesWithCostStats}
          initialSupplierId={supplierId}
          initialMedicineId={medicineId}
          autoOpenScan={scan === "1"}
          storeName={store?.name ?? null}
          storeGstin={store?.gst_no ?? null}
        />
      </div>
    </div>
  );
}
