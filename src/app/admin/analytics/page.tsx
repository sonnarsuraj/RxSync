import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { AnalyticsClient } from "./analytics-client";
import { MRR_PER_PRO } from "@/lib/plans";

type ActivityTier = "active" | "slow" | "inactive";

function tierFor(salesLast7Days: number): ActivityTier {
  if (salesLast7Days >= 140) return "active";
  if (salesLast7Days >= 1) return "slow";
  return "inactive";
}

export default async function AdminAnalyticsPage() {
  const supabase = await createClient();

  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, phone, plan, subscription_status, is_active, created_at, trial_ends_at")
    .order("created_at", { ascending: false });

  const stores = storesData || [];

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  // Fetch recent sales and total GMV across all stores
  const { data: salesData } = await supabase
    .from("sales")
    .select("store_id, total, sale_date");

  const salesCountByStore = new Map<number, number>();
  const gmvByStore = new Map<number, number>();
  let platformTotalGMV = 0;

  for (const row of salesData ?? []) {
    if (row.store_id == null) continue;
    const saleAmt = Number(row.total || 0);
    platformTotalGMV += saleAmt;
    gmvByStore.set(row.store_id, (gmvByStore.get(row.store_id) ?? 0) + saleAmt);

    if (row.sale_date && new Date(row.sale_date) >= sevenDaysAgo) {
      salesCountByStore.set(row.store_id, (salesCountByStore.get(row.store_id) ?? 0) + 1);
    }
  }

  const storesWithActivity = stores
    .filter((s) => s.is_active)
    .map((s) => {
      const salesLast7Days = salesCountByStore.get(s.id) ?? 0;
      const totalGMV = gmvByStore.get(s.id) ?? 0;
      return {
        ...s,
        salesLast7Days,
        totalGMV,
        tier: tierFor(salesLast7Days),
      };
    });

  const tierCounts = { active: 0, slow: 0, inactive: 0 };
  for (const s of storesWithActivity) tierCounts[s.tier]++;

  // Sort so stores needing attention surface first
  const tierOrder: Record<ActivityTier, number> = { inactive: 0, slow: 1, active: 2 };
  storesWithActivity.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier] || a.salesLast7Days - b.salesLast7Days);

  const totalStores = stores.length;
  const proStores = stores.filter((s) => s.plan === "pro").length;
  const trialStores = stores.filter((s) => s.subscription_status === "trial").length;
  const freeStores = totalStores - proStores - trialStores;
  const resolvedStores = totalStores - trialStores;
  const conversionRate = resolvedStores > 0 ? Math.round((proStores / resolvedStores) * 100) : 0;

  const mrr = proStores * MRR_PER_PRO;
  const arr = mrr * 12;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Platform Analytics"
        description="Revenue trajectory, trial conversion, and which stores need a nudge."
      />

      <AnalyticsClient
        stores={storesWithActivity}
        mrr={mrr}
        arr={arr}
        totalGMV={platformTotalGMV}
        conversionRate={conversionRate}
        tierCounts={tierCounts}
        totalStores={totalStores}
        trialStores={trialStores}
        proStores={proStores}
        freeStores={freeStores}
      />
    </div>
  );
}
