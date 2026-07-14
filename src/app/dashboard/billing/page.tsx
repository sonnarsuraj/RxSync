import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Receipt, ScanBarcode } from "lucide-react";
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
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<Receipt className="h-5 w-5" />}
        action={
          <div className="flex items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-2 text-xs text-muted-foreground">
            <ScanBarcode className="h-3.5 w-3.5 text-primary" />
            {t("actionHint")}
          </div>
        }
      />
      <BillingClient storeId={profile.store_id} customers={customers ?? []} />
    </div>
  );
}
