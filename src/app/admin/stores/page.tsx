import { getTranslations } from "next-intl/server";
import { Store, IndianRupee } from "lucide-react";
import { AddStoreForm } from "../add-store-form";
import { StoreListClient, type AdminStore } from "../store-list-client";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at, gstin, phone, address, trial_ends_at")
    .order("created_at", { ascending: false });
    
  const stores = (storesData || []) as AdminStore[];

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Store Directory"
        description="Manage all pharmacies on your platform."
        action={<AddStoreForm />}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-primary" />
            {t("directoryTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <StoreListClient initialStores={stores} />
        </CardContent>
      </Card>
    </div>
  );
}
