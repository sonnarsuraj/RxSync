import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NewPurchaseForm } from "../new-purchase-form";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";

export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ supplierId?: string; medicineId?: string }>;
}) {
  const { supplierId, medicineId } = await searchParams;
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  if (!profile || !canEditInventory(profile.role)) {
    redirect("/dashboard/purchases");
  }

  const supabase = await createClient();
  const [{ data: suppliers }, { data: medicines }] = await Promise.all([
    supabase.from("suppliers").select("id, name").order("name"),
    supabase
      .from("medicines")
      .select("id, name, unit_label, gst_percent")
      .eq("is_active", true)
      .order("name"),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <PageIntro title={t("newPurchaseTitle")} description={t("newPurchaseSubtitle")} />
      <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
        <NewPurchaseForm
          suppliers={suppliers ?? []}
          medicines={medicines ?? []}
          initialSupplierId={supplierId}
          initialMedicineId={medicineId}
        />
      </div>
    </div>
  );
}
