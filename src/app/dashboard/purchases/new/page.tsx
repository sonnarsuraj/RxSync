import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ShoppingCart } from "lucide-react";
import { NewPurchaseForm } from "../new-purchase-form";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";

export default async function NewPurchasePage() {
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
      .select("id, name, unit_label")
      .eq("is_active", true)
      .order("name"),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <PageIntro
        eyebrow="Purchase intake"
        title={t("newPurchaseTitle")}
        description={t("newPurchaseSubtitle")}
        icon={<ShoppingCart className="h-5 w-5" />}
      />
      <div className="section-panel rounded-[1.75rem] border-0 p-4 sm:p-6">
        <NewPurchaseForm suppliers={suppliers ?? []} medicines={medicines ?? []} />
      </div>
    </div>
  );
}
