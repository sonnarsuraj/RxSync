import { ShieldCheck } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AuditLogsClient, type AuditLogItem } from "./audit-logs-client";

export default async function AdminAuditLogsPage(props: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();

  const LOG_ROW_LIMIT = 200;

  // The "Today"/"Last 7 Days"/custom range filters used to run entirely
  // client-side over whatever the unfiltered query already fetched — since
  // that fetch is always capped at LOG_ROW_LIMIT most-recent rows, no
  // client-side filter could ever reach further back than wherever that cap
  // happened to land chronologically. "All Time" didn't mean all time, and
  // a real historical-incident lookup (the actual motivating ask) was
  // impossible once the platform generated more than ~200 events since
  // then. Fixed by resolving the range server-side and pushing it into the
  // query itself via .gte()/.lte(), same pattern as reports/page.tsx's
  // from/to param handling.
  const rangeParam = searchParams.range;
  const fromParam = searchParams.from;
  const toParam = searchParams.to;

  let dateFrom: string | undefined;
  let dateTo: string | undefined;
  if (fromParam && toParam) {
    dateFrom = `${fromParam}T00:00:00.000Z`;
    dateTo = `${toParam}T23:59:59.999Z`;
  } else if (rangeParam === "today") {
    dateFrom = new Date().toISOString().slice(0, 10) + "T00:00:00.000Z";
  } else if (rangeParam === "7days") {
    dateFrom = new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }

  // Exact total for the ACTIVE range (not the all-time grand total) —
  // otherwise "showing 200 of N" would compare a filtered fetch against an
  // unfiltered count and always look truncated even when it isn't.
  let countQuery = supabase.from("audit_logs").select("id", { count: "exact", head: true });
  if (dateFrom) countQuery = countQuery.gte("created_at", dateFrom);
  if (dateTo) countQuery = countQuery.lte("created_at", dateTo);
  const { count: totalLogCount } = await countQuery;

  // 1. Query raw audit_logs with store relation. actor_id references auth.users(id),
  // which PostgREST can't embed-join across schemas (relation error) — resolved
  // below via a separate profiles lookup instead.
  let logsQuery = supabase
    .from("audit_logs")
    .select(`
      id,
      created_at,
      action,
      actor_id,
      store_id,
      target_id,
      ip_address,
      details,
      stores (name)
    `);
  if (dateFrom) logsQuery = logsQuery.gte("created_at", dateFrom);
  if (dateTo) logsQuery = logsQuery.lte("created_at", dateTo);
  const { data: rawLogs } = await logsQuery
    .order("created_at", { ascending: false })
    .limit(LOG_ROW_LIMIT)
    .returns<
      {
        id: string;
        created_at: string;
        action: string;
        actor_id: string | null;
        store_id: number | null;
        target_id: string | null;
        ip_address: string | null;
        details: Record<string, unknown> | null;
        stores: { name: string } | null;
      }[]
    >();

  const logsData = rawLogs || [];

  // 2. Fetch actor names + emails separately. `profiles` has no `email` column —
  // email only exists in auth.users, reachable via the admin API, not a plain
  // table select (selecting a nonexistent column fails the query outright, which
  // silently fell through to "System" for every single row, not just missing ones).
  const actorIds = Array.from(new Set(logsData.map((l) => l.actor_id).filter(Boolean))) as string[];
  const profileMap = new Map<string, { full_name: string }>();
  const emailMap = new Map<string, string>();

  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);

    if (profiles) {
      for (const p of profiles) {
        profileMap.set(p.id, { full_name: p.full_name });
      }
    }

    const admin = createAdminClient();
    const emails = await Promise.all(actorIds.map((id) => admin.auth.admin.getUserById(id)));
    actorIds.forEach((id, i) => {
      const email = emails[i].data.user?.email;
      if (email) emailMap.set(id, email);
    });
  }

  // 3. Map final audit log items cleanly
  const logs: AuditLogItem[] = logsData.map((row) => {
    const profile = row.actor_id ? profileMap.get(row.actor_id) : undefined;
    return {
      id: row.id,
      created_at: row.created_at,
      action: row.action,
      actor_id: row.actor_id,
      actor_name: profile?.full_name || "System",
      actor_email: row.actor_id ? emailMap.get(row.actor_id) : undefined,
      store_id: row.store_id,
      store_name: row.stores?.name || undefined,
      target_id: row.target_id,
      ip_address: row.ip_address,
      details: row.details || {},
    };
  });

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Security Audit Logs"
        description="Inspect administrative actions, store impersonations, security events, and rate-limiting alerts."
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Platform Audit Events ({logs.length}{(totalLogCount ?? 0) > logs.length ? ` of ${totalLogCount}` : ""})
          </CardTitle>
          {(totalLogCount ?? 0) > logs.length ? (
            <span className="text-[11px] text-muted-foreground">
              Showing the most recent {LOG_ROW_LIMIT} events
            </span>
          ) : null}
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <AuditLogsClient
            initialLogs={logs}
            activeRange={fromParam && toParam ? "custom" : rangeParam === "today" ? "today" : rangeParam === "7days" ? "7days" : "all"}
            activeFrom={fromParam}
            activeTo={toParam}
          />
        </CardContent>
      </Card>
    </div>
  );
}
