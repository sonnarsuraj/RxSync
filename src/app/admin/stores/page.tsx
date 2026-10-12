import { getTranslations } from "next-intl/server";
import { Store, Building2, Crown, Clock, AlertTriangle, UserCheck } from "lucide-react";
import { AddStoreForm } from "../add-store-form";
import { StoreListClient, type AdminStore } from "../store-list-client";
import { PageIntro } from "@/components/page-intro";
import { MRR_PER_PRO } from "@/lib/plans";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/metric-card";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { differenceInDays, parseISO } from "date-fns";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, plan_term, subscription_status, is_active, created_at, gstin, phone, address, trial_ends_at, paid_until, closed_at")
    .order("created_at", { ascending: false });

  const rawStores = storesData || [];

  // Fetch owner name/email for each store
  const admin = createAdminClient();
  const { data: ownerProfiles } = await admin
    .from("profiles")
    .select("id, store_id, full_name")
    .eq("role", "owner");

  const ownerByStoreId = new Map<number, { name: string; email: string | null }>();
  if (ownerProfiles?.length) {
    const emails = await Promise.all(
      ownerProfiles.map((p) => admin.auth.admin.getUserById(p.id)),
    );
    ownerProfiles.forEach((p, i) => {
      if (p.store_id) {
        ownerByStoreId.set(p.store_id, {
          name: p.full_name,
          email: emails[i].data.user?.email ?? null,
        });
      }
    });
  }

  const stores = rawStores.map((s) => ({
    ...s,
    id: String(s.id),
    owner_name: ownerByStoreId.get(s.id)?.name ?? null,
    owner_email: ownerByStoreId.get(s.id)?.email ?? null,
  })) as AdminStore[];

  // Directory KPI Highlights
  const totalStores = stores.length;
  const proStores = stores.filter((s) => s.plan === "pro").length;
  const sixMonthStores = stores.filter((s) => s.plan === "pro" && s.plan_term === "6m").length;
  const twelveMonthStores = stores.filter((s) => s.plan === "pro" && s.plan_term === "12m").length;
  const trialStores = stores.filter((s) => s.subscription_status === "trial").length;
  const suspendedStores = stores.filter((s) => !s.is_active || s.subscription_status === "suspended").length;

  const now = new Date();
  const expiringTrialsCount = stores.filter((s) => {
    if (s.subscription_status !== "trial" || !s.trial_ends_at) return false;
    const ends = parseISO(s.trial_ends_at);
    const left = differenceInDays(ends, now);
    return left >= 0 && left <= 3;
  }).length;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 pb-8">
      <PageIntro
        title="Pharmacy Directory"
        description="Manage all pharmacy store accounts, subscription tiers, trial extensions, and store access."
        action={<AddStoreForm />}
      />

      {/* Store Directory KPI Metric Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Workspaces"
          value={totalStores}
          hint={`${stores.filter((s) => s.is_active).length} active platform stores`}
        />
        <MetricCard
          label="Pro Subscriptions"
          value={proStores}
          hint={`${sixMonthStores} on 6-month · ${twelveMonthStores} on 12-month · ≈₹${(proStores * MRR_PER_PRO).toLocaleString("en-IN")}/mo`}
          tone="success"
        />
        <MetricCard
          label="Active Trials"
          value={trialStores}
          hint={expiringTrialsCount > 0 ? `${expiringTrialsCount} trials expiring in < 3 days` : "14-day free trial stores"}
          tone={expiringTrialsCount > 0 ? "warning" : "default"}
        />
        <MetricCard
          label="Suspended / Paused"
          value={suspendedStores}
          hint={suspendedStores > 0 ? "Workspaces with blocked access" : "All stores healthy"}
          tone={suspendedStores > 0 ? "warning" : "default"}
        />
      </div>

      <Card className="border-border/80 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border/40 pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <Store className="h-4 w-4 text-primary" />
            {t("directoryTitle")}
          </CardTitle>
          <span className="text-xs text-muted-foreground font-medium">
            Click any row to inspect deep metrics & contact details
          </span>
        </CardHeader>
        <CardContent className="p-0">
          <StoreListClient initialStores={stores} />
        </CardContent>
      </Card>
    </div>
  );
}
