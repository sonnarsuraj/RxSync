import Link from "next/link";
import { MRR_PER_PRO } from "@/lib/plans";
import { getTranslations } from "next-intl/server";
import { 
  Building2, 
  TrendingUp, 
  Clock, 
  ShieldCheck, 
  Package, 
  Receipt, 
  Megaphone, 
  Activity, 
  Store,
  ChevronRight,
  AlertTriangle,
  Sparkles,
  Key,
  UserCheck,
  FileCode,
  ShieldAlert,
  HelpCircle
} from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AnalyticsCharts } from "./analytics-charts";
import { AddStoreForm } from "./add-store-form";
import { RecentStoresCard } from "./recent-stores-card";
import { paidPeriodState } from "@/lib/auth/account-access";
import { formatDistanceToNow, parseISO, differenceInDays } from "date-fns";

export default async function AdminDashboardPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const admin = createAdminClient();

  // 1. Fetch stores
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, plan_term, subscription_status, is_active, created_at, gstin, phone, address, trial_ends_at, paid_until, closed_at")
    .order("created_at", { ascending: false });

  const rawStores = storesData || [];

  // Owner details for each store
  const { data: ownerProfiles } = await admin
    .from("profiles")
    .select("id, store_id, full_name")
    .eq("role", "owner");

  const ownerByStoreId = new Map<number, { name: string; email: string | null }>();
  if (ownerProfiles?.length) {
    const emails = await Promise.all(
      ownerProfiles.map((p) => admin.auth.admin.getUserById(p.id))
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
  }));

  // 2. Metrics calculation
  const totalStores = stores.length;
  const proStores = stores.filter((store) => store.plan === "pro").length;
  const sixMonthStores = stores.filter((store) => store.plan === "pro" && store.plan_term === "6m").length;
  const twelveMonthStores = stores.filter((store) => store.plan === "pro" && store.plan_term === "12m").length;
  const trialStores = stores.filter((store) => store.subscription_status === "trial").length;
  const resolvedStores = totalStores - trialStores;
  const conversionRate = resolvedStores > 0 ? Math.round((proStores / resolvedStores) * 100) : 0;
  

  // Real revenue from recorded subscription payments. MRR = each non-void
  // payment whose period covers today, spread evenly over its months. Until
  // the first payment is recorded, fall back to the plan-count estimate.
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStart = `${todayStr.slice(0, 7)}-01`;
  const { data: payments } = await supabase
    .from("subscription_payments")
    .select("amount, paid_on, period_start, period_end")
    .is("voided_at", null);
  const paymentRows = payments ?? [];
  const collectedThisMonth = paymentRows
    .filter((p) => p.paid_on >= monthStart)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const realMrr = Math.round(
    paymentRows
      .filter((p) => p.period_start <= todayStr && p.period_end >= todayStr)
      .reduce((sum, p) => {
        const days = (Date.parse(p.period_end) - Date.parse(p.period_start)) / 86_400_000 + 1;
        return sum + Number(p.amount) / Math.max(1, days / 30.44);
      }, 0),
  );
  const hasPayments = paymentRows.length > 0;
  const estimatedMrr = hasPayments ? realMrr : proStores * MRR_PER_PRO;
  const estimatedArr = estimatedMrr * 12;
  const arpu = totalStores > 0 ? Math.round(estimatedMrr / totalStores) : 0;

  // Paying stores whose paid-until is within 7 days, or already lapsed and
  // inside the 7-day grace — the renewals to chase this week.
  const renewalsDue = stores.filter((s) => {
    if (s.subscription_status !== "active" || s.plan !== "pro" || !s.paid_until) return false;
    const state = paidPeriodState(s.paid_until);
    return state.renewalDue && !state.lockedOut;
  });

  // 3. Expiring trials check (trials ending within next 3 days)
  const now = new Date();
  const expiringTrialStores = stores.filter((s) => {
    if (s.subscription_status !== "trial" || !s.trial_ends_at) return false;
    const ends = parseISO(s.trial_ends_at);
    const daysLeft = differenceInDays(ends, now);
    return daysLeft >= 0 && daysLeft <= 3;
  });

  // 4. Additional platform counts & metrics
  const [{ count: catalogCount }, { count: salesVolumeCount }, { count: totalLogsCount }, { data: recentAuditLogs }] = await Promise.all([
    supabase.from("medicines").select("id", { count: "exact", head: true }),
    supabase.from("sales").select("id", { count: "exact", head: true }),
    supabase.from("audit_logs").select("id", { count: "exact", head: true }),
    supabase
      .from("audit_logs")
      .select("id, created_at, action, actor_id, store_id, details, stores(name)")
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  // Fetch actor profile names for audit logs
  const logActorIds = Array.from(new Set((recentAuditLogs || []).map((l) => l.actor_id).filter(Boolean))) as string[];
  const actorNameMap = new Map<string, string>();
  if (logActorIds.length > 0) {
    const { data: logProfiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", logActorIds);
    (logProfiles || []).forEach((p) => actorNameMap.set(p.id, p.full_name));
  }

  const formattedRecentLogs = (recentAuditLogs || []).map((log) => ({
    id: log.id,
    action: log.action,
    actorName: log.actor_id ? actorNameMap.get(log.actor_id) || "System User" : "System",
    storeName: (log.stores as unknown as { name?: string } | null)?.name || "Platform",
    createdAt: log.created_at,
  }));

  // Icon selector helper for audit log actions
  const getAuditActionIcon = (action: string) => {
    const act = (action || "").toUpperCase();
    if (act.includes("LOGIN") || act.includes("AUTH")) return <Key className="h-3.5 w-3.5 text-amber-600 shrink-0" />;
    if (act.includes("IMPERSONAT")) return <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />;
    if (act.includes("STORE") || act.includes("PLAN")) return <Store className="h-3.5 w-3.5 text-primary shrink-0" />;
    if (act.includes("FAIL") || act.includes("WARN") || act.includes("SUSPEND")) return <ShieldAlert className="h-3.5 w-3.5 text-destructive shrink-0" />;
    return <FileCode className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 pb-8">
      {/* Page Header with Quick Platform Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border/60 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              Platform Control Center
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[10px] font-bold uppercase">
              Super Admin
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Monitor tenant pharmacy workspaces, subscription revenue, platform analytics, and security activity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AddStoreForm />
          <Button variant="outline" size="sm" render={<Link href="/admin/announcements" />} nativeButton={false} className="gap-1.5 text-xs">
            <Megaphone className="h-3.5 w-3.5 text-amber-600" />
            Announcements
          </Button>
          <Button variant="outline" size="sm" render={<Link href="/admin/audit-logs" />} nativeButton={false} className="gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Security Trail
          </Button>
        </div>
      </div>

      {/* Expiring Trials Lead Banner (If any) */}
      {expiringTrialStores.length > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-4 py-3 text-sm text-warning animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <div className="text-xs">
              <strong className="font-bold text-warning">{expiringTrialStores.length} Pharmacy Trials Expiring Soon: </strong>
              <span>
                {expiringTrialStores.map((s) => s.name).join(", ")} — reach out to convert to Pro or extend trial.
              </span>
            </div>
          </div>
          <Button variant="outline" size="sm" render={<Link href="/admin/stores" />} nativeButton={false} className="h-7 text-xs bg-card border-amber-200 dark:border-amber-400/30 text-warning hover:bg-amber-200 shrink-0">
            Manage Trials &rarr;
          </Button>
        </div>
      ) : null}

      {renewalsDue.length > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <div className="text-xs">
              <strong className="font-bold">{renewalsDue.length} renewal{renewalsDue.length > 1 ? "s" : ""} due: </strong>
              <span>
                {renewalsDue.map((s) => `${s.name} (until ${s.paid_until})`).join(", ")} — collect payment and use
                &quot;Record payment&quot;.
              </span>
            </div>
          </div>
          <Button variant="outline" size="sm" render={<Link href="/admin/payments" />} nativeButton={false} className="h-7 shrink-0 bg-card text-xs">
            Payments &rarr;
          </Button>
        </div>
      ) : null}

      {/* Top Metric Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={hasPayments ? "MRR (from payments)" : "Est. MRR (no payments recorded yet)"}
          value={`₹${estimatedMrr.toLocaleString("en-IN")}`}
          hint={`Collected this month ₹${collectedThisMonth.toLocaleString("en-IN")} · ARR ₹${estimatedArr.toLocaleString("en-IN")}`}
          tone="success"
        />
        <MetricCard
          label="Total Pharmacies"
          value={totalStores}
          hint={`${stores.filter(s => s.is_active).length} active · Avg ARPU ₹${arpu.toLocaleString("en-IN")}`}
        />
        <MetricCard
          label="Active 14-Day Trials"
          value={trialStores}
          hint={expiringTrialStores.length > 0 ? `${expiringTrialStores.length} trials expiring in < 3 days` : "Pharmacies in trial period"}
          tone={trialStores > 0 ? "warning" : "default"}
        />
        <MetricCard
          label="Trial Conversion Rate"
          value={`${conversionRate}%`}
          hint={`${proStores} Pro · ${sixMonthStores} on 6-month, ${twelveMonthStores} on 12-month`}
          tone="success"
        />
      </div>

      {/* System Quick Snapshot Bar */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Link href="/admin/catalog" className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 shadow-2xs transition-all hover:border-primary/40 hover:shadow-xs group">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Package className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Master Catalog</p>
            <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
              {(catalogCount ?? 0).toLocaleString("en-IN")} SKUs
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground/60 group-hover:text-primary transition-colors" />
        </Link>

        <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 shadow-2xs">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Platform Sales Volume</p>
            <p className="text-sm font-bold text-foreground">
              {(salesVolumeCount ?? 0).toLocaleString("en-IN")} Invoices
            </p>
          </div>
        </div>

        <Link href="/admin/audit-logs" className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 shadow-2xs transition-all hover:border-primary/40 hover:shadow-xs group">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Security Logs</p>
            <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
              {(totalLogsCount ?? 0).toLocaleString("en-IN")} Logged Events
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground/60 group-hover:text-primary transition-colors" />
        </Link>

        <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 shadow-2xs">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">System Status</p>
            <p className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
              100% Operational
            </p>
          </div>
        </div>
      </div>

      {/* Analytics & Subscription Trends */}
      <AnalyticsCharts stores={stores} />

      {/* Lower Section: Recent Stores with Search & Security Logs Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Searchable Pharmacy Workspaces (7 cols) */}
        <div className="lg:col-span-7">
          <RecentStoresCard stores={stores} />
        </div>

        {/* Security Audit Feed (5 cols) */}
        <Card className="lg:col-span-5 border-border/80 shadow-xs flex flex-col justify-between h-full">
          <div>
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/40">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Security & Audit Feed
                </CardTitle>
                <CardDescription className="text-xs">
                  Latest system events & admin security activity
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" render={<Link href="/admin/audit-logs" />} nativeButton={false} className="text-xs text-primary font-semibold hover:bg-primary/5">
                View All &rarr;
              </Button>
            </CardHeader>
            <CardContent className="p-3.5">
              <div className="flex flex-col gap-3">
                {formattedRecentLogs.length > 0 ? (
                  formattedRecentLogs.map((log) => {
                    let timeAgo = "";
                    if (log.createdAt) {
                      try {
                        timeAgo = formatDistanceToNow(parseISO(log.createdAt), { addSuffix: true });
                      } catch {
                        timeAgo = "";
                      }
                    }
                    return (
                      <div key={log.id} className="flex items-start justify-between gap-2.5 rounded-lg border border-border/50 bg-background/60 p-2.5 text-xs transition-colors hover:border-border">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <div className="mt-0.5 shrink-0">
                            {getAuditActionIcon(log.action)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-foreground truncate">{log.action}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                                {log.storeName}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                              By <strong className="text-foreground">{log.actorName}</strong>
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap pl-1">
                          {timeAgo}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-muted-foreground py-6 text-center italic">No audit logs recorded yet.</p>
                )}
              </div>
            </CardContent>
          </div>
          <div className="border-t border-border/40 p-3 bg-muted/20 rounded-b-xl flex items-center justify-between text-xs text-muted-foreground">
            <span>Real-time security log tracking</span>
            <Link href="/admin/audit-logs" className="text-primary font-semibold hover:underline">
              Inspect Audit Logs
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
