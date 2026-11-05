import { redirect } from "next/navigation";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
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
  // Paged: a store with more than 1,000 medicines would otherwise be missing the rest from the count.
  const { data } = await fetchAllRows<CountMedicine>((from, to) =>
    supabase
      .from("medicines")
      .select("id, name, barcode, unit_label, medicine_batches(id, batch_no, expiry_date, quantity_on_hand)")
      .eq("is_active", true)
      .eq("store_id", profile.store_id as number)
      .order("name")
      .order("id")
      .range(from, to)
      .returns<CountMedicine[]>(),
  );

  // Only medicines that have at least one batch can be counted (a count adjusts batches).
  const medicines = (data ?? []).filter((m) => m.medicine_batches.length > 0);

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
      />
      <StockCountClient storeId={profile.store_id} medicines={medicines} />
    </div>
  );

}
