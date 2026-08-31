import { getTranslations } from "next-intl/server";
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
  const proStores = stores.filter((store) => store.plan === "pro").length;
  const trialStores = stores.filter((store) => store.subscription_status === "trial").length;
  // Conversion rate over stores that have actually EXITED their trial (converted to
  // Pro, or resolved some other way) — a store still mid-trial hasn't had a chance to
  // convert yet, so including it in the denominator (as plain proStores/totalStores
  // does) understates the real rate and gets worse the more stores are currently
  // trialing, which is backwards for a metric meant to signal trial health.
  const resolvedStores = totalStores - trialStores;
  const conversionRate = resolvedStores > 0 ? Math.round((proStores / resolvedStores) * 100) : 0;
  
  // MRR Calculation
  const MRR_PER_PRO = 1999;
  const estimatedMrr = proStores * MRR_PER_PRO;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Platform Overview"
        description="Monitor revenue, SaaS subscription growth, and overall platform health."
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
          label="Active Trials"
          value={trialStores}
          hint="Stores on 14-day free trial"
          tone="warning"
        />
        <MetricCard
          label="Trial Conversion Rate"
          value={`${conversionRate}%`}
          hint="Stores converted from Trial to Pro"
          tone="success"
        />
      </div>

      <AnalyticsCharts stores={stores} />
    </div>
  );
}
