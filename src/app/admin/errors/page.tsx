import Link from "next/link";
import { Bug } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDateTime } from "@/lib/utils";
import { isoAgo } from "@/lib/device-info";
import { ResolveErrorButton } from "./resolve-error-button";

type ErrorRow = {
  id: number;
  source: "server" | "client" | "global";
  message: string;
  stack: string | null;
  digest: string | null;
  path: string | null;
  store_id: number | null;
  occurrences: number;
  last_seen_at: string;
  created_at: string;
  resolved_at: string | null;
  stores: { name: string } | null;
};

const SOURCE_LABEL = { server: "Server", client: "Browser", global: "Root layout" } as const;

/**
 * Errors the app caught itself (src/lib/error-log.ts) — replaces the removed Sentry. One row
 * per distinct bug with a counter. Server errors are only recorded in production.
 */
export default async function AdminErrorsPage() {
  const admin = createAdminClient();
  const [{ data: open }, { data: recentlyResolved }] = await Promise.all([
    admin
      .from("error_logs")
      .select("id, source, message, stack, digest, path, store_id, occurrences, last_seen_at, created_at, resolved_at, stores(name)")
      .is("resolved_at", null)
      .order("last_seen_at", { ascending: false })
      .limit(100)
      .returns<ErrorRow[]>(),
    admin
      .from("error_logs")
      .select("id, message, resolved_at")
      .not("resolved_at", "is", null)
      .gte("resolved_at", isoAgo(7 * 24 * 60 * 60 * 1000))
      .returns<{ id: number; message: string; resolved_at: string }[]>(),
  ]);

  const rows = open ?? [];
  const last24h = rows.filter((r) => r.last_seen_at >= isoAgo(24 * 60 * 60 * 1000));
  const occurrencesTotal = rows.reduce((sum, r) => sum + r.occurrences, 0);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <PageIntro
        title="Errors"
        description="Crashes and unexpected errors the app caught, grouped so the same bug is one line with a count. Mark one resolved after you fix it; if it comes back it reopens."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricCard label="Open errors" value={rows.length} hint={`${occurrencesTotal} occurrences in total`} tone={rows.length ? "warning" : "success"} />
        <MetricCard label="Seen in the last 24 hours" value={last24h.length} hint="Distinct errors still happening" tone={last24h.length ? "warning" : "default"} />
        <MetricCard label="Resolved this week" value={recentlyResolved?.length ?? 0} hint="Marked resolved in the last 7 days" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bug className="h-4 w-4" /> Open errors
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No open errors. Nothing has crashed since the last time you cleared this list.</p>
          ) : (
            rows.map((r) => (
              <div key={r.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold">{r.message}</p>
                    <p className="mt-0.5 break-all text-xs text-muted-foreground">{r.path ?? "—"}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={r.source === "server" ? "destructive" : "warning"}>{SOURCE_LABEL[r.source]}</Badge>
                    <Badge variant="outline">×{r.occurrences}</Badge>
                    <ResolveErrorButton id={r.id} />
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  First {formatDateTime(r.created_at)} · last {formatDateTime(r.last_seen_at)}
                  {r.stores?.name ? (
                    <>
                      {" · "}
                      <Link href={`/admin/stores/${r.store_id}`} className="underline underline-offset-2">
                        {r.stores.name}
                      </Link>
                    </>
                  ) : null}
                  {r.digest ? ` · digest ${r.digest}` : ""}
                </p>
                {r.stack ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium text-primary">Stack trace</summary>
                    <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-muted/50 p-2 text-[11px] leading-snug">{r.stack}</pre>
                  </details>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
