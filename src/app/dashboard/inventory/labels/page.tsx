import { redirect } from "next/navigation";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { canEditInventory, getCurrentProfile } from "@/lib/auth/get-profile";
import { LabelsClient, type LabelMedicine } from "./labels-client";

/**
 * Print barcode labels for medicines. Medicines that have no barcode can be given an in-store
 * one on the spot (see internalBarcodeFor), so the whole shelf can be labelled and then
 * scanned at billing, stock count and purchase entry. Owners and pharmacists only, because
 * assigning a barcode changes the medicine.
 */
export default async function LabelsPage() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) redirect("/dashboard/inventory");

  const t = await getTranslations("Labels");
  const supabase = await createClient();
  const { data } = await fetchAllRows<LabelMedicine>((from, to) =>
    supabase
      .from("medicines")
      .select("id, name, barcode")
      .eq("is_active", true)
      .eq("store_id", profile.store_id as number)
      .order("name")
      .order("id")
      .range(from, to)
      .returns<LabelMedicine[]>(),
  );

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
      />
      <LabelsClient medicines={data ?? []} />
    </div>
  );

}
