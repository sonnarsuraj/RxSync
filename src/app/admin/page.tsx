import { getTranslations } from "next-intl/server";
import { Store, IndianRupee } from "lucide-react";
import { AddStoreForm } from "./add-store-form";
import { StoreListClient, type AdminStore } from "./store-list-client";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at, gstin, phone, address")
    .order("created_at", { ascending: false });
    
  const stores = (storesData || []) as AdminStore[];

  const totalStores = stores.length;
  const activeStores = stores.filter((store) => store.is_active).length;
  const proStores = stores.filter((store) => store.plan === "pro").length;
  
  // MRR Calculation
  const MRR_PER_PRO = 1999;
  const estimatedMrr = proStores * MRR_PER_PRO;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={<AddStoreForm />}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Est. MRR (Monthly Revenue)"
          value={`₹${estimatedMrr.toLocaleString("en-IN")}`}
          hint="Based on active Pro subscriptions"
          tone="success"
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <MetricCard
          label={t("metricTotalStores")}
          value={totalStores}
          hint={t("metricTotalStoresHint")}
        />
        <MetricCard
          label={t("metricActiveStores")}
          value={activeStores}
          hint={t("metricActiveStoresHint")}
          tone="success"
        />
        <MetricCard
          label={t("metricProStores")}
          value={proStores}
          hint={t("metricProStoresHint")}
        />
      </div>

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
