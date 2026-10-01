import Link from "next/link";
import { Check, X } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeStoreHealth, nudgeMessage, type HealthLevel } from "@/lib/admin-health";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

type Activity = {
  store_id: number;
  last_sale_at: string | null;
  sales_7d: number;
  sales_prev_7d: number;
  sales_total: number;
  medicines_count: number;
  stocked_medicines: number;
  customers_count: number;
  open_tickets: number;
};

const LEVEL_BADGE: Record<HealthLevel, { label: string; variant: "success" | "warning" | "destructive" }> = {
  healthy: { label: "Healthy", variant: "success" },
  watch: { label: "Watch", variant: "warning" },
  at_risk: { label: "At risk", variant: "destructive" },
};

export default async function AdminHealthPage() {
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: stores }, { data: activity }, { data: owners }, usersRes] = await Promise.all([
    supabase
      .from("stores")
      .select("id, name, phone, plan, subscription_status, trial_ends_at, created_at, is_active, closed_at")
      .is("closed_at", null),
    supabase.rpc("admin_store_activity"),
    admin.from("profiles").select("id, store_id").eq("role", "owner"),
    // One call for every login's last_sign_in_at (vs. one getUserById per store).
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);

  const activityByStore = new Map(((activity ?? []) as Activity[]).map((a) => [a.store_id, a]));
  const lastLoginByUser = new Map((usersRes.data?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  const ownerLoginByStore = new Map<number, string | null>();
  for (const o of owners ?? []) {
    if (o.store_id) ownerLoginByStore.set(o.store_id, lastLoginByUser.get(o.id) ?? null);
  }

  const rows = (stores ?? [])
    .filter((s) => s.is_active)
    .map((s) => {
      const a = activityByStore.get(s.id);
      const health = computeStoreHealth({
        createdAt: s.created_at,
        subscriptionStatus: s.subscription_status,
        trialEndsAt: s.trial_ends_at,
        lastSaleAt: a?.last_sale_at ?? null,
        sales7d: Number(a?.sales_7d ?? 0),
        salesPrev7d: Number(a?.sales_prev_7d ?? 0),
        salesTotal: Number(a?.sales_total ?? 0),
        medicinesCount: Number(a?.medicines_count ?? 0),
        stockedMedicines: Number(a?.stocked_medicines ?? 0),
        customersCount: Number(a?.customers_count ?? 0),
        openTickets: Number(a?.open_tickets ?? 0),
        lastLoginAt: ownerLoginByStore.get(s.id) ?? null,
      });
      return { store: s, health, sales7d: Number(a?.sales_7d ?? 0) };
    })
    .sort((a, b) => a.health.score - b.health.score);

  const counts = { healthy: 0, watch: 0, at_risk: 0 };
  for (const r of rows) counts[r.health.level]++;
  const needsAttention = rows.filter((r) => r.health.level !== "healthy");
  const thirtyDaysAgo = new Date().getTime() - 30 * 86_400_000;
  const onboarding = rows
    .filter((r) => new Date(r.store.created_at).getTime() >= thirtyDaysAgo)
    .sort((a, b) => b.store.created_at.localeCompare(a.store.created_at));
  const stuckOnboarding = onboarding.filter((r) => r.health.setupSteps.some((s) => !s.done)).length;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Store Health"
        description="Who is using RxSync well, who is slipping, and which new stores are stuck in setup — with a ready WhatsApp nudge."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Healthy" value={counts.healthy} hint="Score 70+" tone="success" />
        <MetricCard label="Watch" value={counts.watch} hint="Score 40–69" tone="warning" />
        <MetricCard label="At risk" value={counts.at_risk} hint="Score under 40" tone={counts.at_risk ? "destructive" : "default"} />
        <MetricCard label="New stores stuck in setup" value={stuckOnboarding} hint={`of ${onboarding.length} joined in 30 days`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Needs attention</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {needsAttention.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Store</TableHead>
                    <TableHead>Health</TableHead>
                    <TableHead>Why</TableHead>
                    <TableHead className="text-right">Bills (7d)</TableHead>
                    <TableHead className="text-right">Nudge</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {needsAttention.map(({ store, health, sales7d }) => (
                    <TableRow key={store.id}>
                      <TableCell>
                        <Link href={`/admin/stores/${store.id}`} className="font-medium hover:underline">{store.name}</Link>
                        <span className="block text-xs capitalize text-muted-foreground">
                          {store.subscription_status === "trial" ? "Trial" : store.plan}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={LEVEL_BADGE[health.level].variant}>
                          {health.score} · {LEVEL_BADGE[health.level].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[420px] text-xs text-muted-foreground">
                        {health.reasons.length ? health.reasons.join(" · ") : "Low overall activity"}
                      </TableCell>
                      <TableCell className="text-right">{sales7d}</TableCell>
                      <TableCell className="text-right">
                        {store.phone ? (
                          <a
                            href={buildWhatsAppShareUrl(store.phone, nudgeMessage(store.name, health))}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            WhatsApp
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">no phone</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Every active store is healthy.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">New stores — setup progress (last 30 days)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {onboarding.length > 0 ? (
            onboarding.map(({ store, health }) => (
              <div key={store.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <Link href={`/admin/stores/${store.id}`} className="text-sm font-medium hover:underline">{store.name}</Link>
                <span className="flex flex-wrap gap-1.5">
                  {health.setupSteps.map((step) => (
                    <span
                      key={step.label}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                        step.done ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {step.done ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {step.label}
                    </span>
                  ))}
                </span>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No stores joined in the last 30 days.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
