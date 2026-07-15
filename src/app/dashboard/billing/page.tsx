import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { PageIntro } from "@/components/page-intro";
import { BillingClient } from "./billing-client";

export default async function BillingPage() {
  const t = await getTranslations("Billing");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");

  const supabase = await createClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, phone")
    .order("name");

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <BillingClient storeId={profile.store_id} customers={customers ?? []} />
    </div>
  );
}
