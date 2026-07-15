import { getTranslations } from "next-intl/server";
import { IndianRupee, Store, TrendingUp, Users } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { AnalyticsCharts } from "./analytics-charts";

export default async function AdminDashboardPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  
  // Fetch stores for metrics
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at");
    
  const stores = storesData || [];

  const totalStores = stores.length;
  const activeStores = stores.filter((store) => store.is_active).length;
  const proStores = stores.filter((store) => store.plan === "pro").length;
  
  // MRR Calculation
  const MRR_PER_PRO = 1999;
  const estimatedMrr = proStores * MRR_PER_PRO;

  // We need to pass data to AnalyticsCharts for visualization
  // E.g., aggregate signups by month
  
  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Platform Overview"
        description="Monitor revenue, growth, and overall platform health."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Est. MRR (Monthly Revenue)"
          value={`₹${estimatedMrr.toLocaleString("en-IN")}`}
          hint="Based on active Pro subscriptions"
          tone="success"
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

      {/* Recharts Analytics Component */}
      <AnalyticsCharts stores={stores} />
      
    </div>
  );
}
