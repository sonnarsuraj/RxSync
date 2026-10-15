import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { canEditInventory, getCurrentProfile } from "@/lib/auth/get-profile";
import { StockCountClient, type CountMedicine } from "./stock-count-client";

/**
 * Physical stock count: scan or search a medicine, type what is really on the shelf per batch,
 * review the differences, then post them as stock adjustments (reason "correction"). Same
 * permission as any other stock change: owners and pharmacists only.
 */
export default async function StockCountPage() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) redirect("/dashboard/inventory");

  const t = await getTranslations("StockCount");
  const supabase = await createClient();
  const { data } = await supabase
    .from("medicines")
    .select("id, name, barcode, unit_label, medicine_batches(id, batch_no, expiry_date, quantity_on_hand)")
    .eq("is_active", true)
    .eq("store_id", profile.store_id)
    .order("name")
    .limit(5000)
    .returns<CountMedicine[]>();

  // Only medicines that have at least one batch can be counted (a count adjusts batches).
  const medicines = (data ?? []).filter((m) => m.medicine_batches.length > 0);

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        backHref="/dashboard/inventory"
        backLabel="Back to Inventory"
      />
      <StockCountClient storeId={profile.store_id} medicines={medicines} />
    </div>
  );

}
