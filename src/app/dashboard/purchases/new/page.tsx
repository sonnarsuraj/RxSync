import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { NewPurchaseForm } from "../new-purchase-form";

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
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("newPurchaseTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("newPurchaseSubtitle")}</p>
      </div>
      <NewPurchaseForm suppliers={suppliers ?? []} medicines={medicines ?? []} />
    </div>
  );
}
