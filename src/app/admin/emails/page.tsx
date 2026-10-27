import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { timeLabel } from "@/lib/daily-summary/time";
import { AutomationControls, MasterSwitch, SchedulerActions } from "./email-controls";
import { EmailLogActions } from "./email-log-actions";
import { SendTimeSelect, StoreSendMenu } from "./store-email-row";

const PAGE_SIZE = 50;

const KIND_LABEL: Record<string, string> = {
  daily_summary: "Daily sales",
  renewal_reminder: "Renewal reminder",
  new_device_signin: "New-device alert",
  admin_digest: "Admin brief",
  verify: "Verify code",
  reset: "Reset code",
  welcome: "Welcome",
};

const TRIGGER_LABEL: Record<string, string> = {
  cron: "Scheduled",
  admin_send: "Admin send",
  admin_test: "Admin test",
  admin_resend: "Resent",
  owner_sample: "Owner sample",
  signup: "On signup",
};

const LANG_LABEL: Record<string, string> = { en: "English", hi: "हिन्दी", mr: "मराठी" };

type Overview = {
  scheduler_url: string | null;
  scheduler_has_secret: boolean;
  cron_active: boolean;
  cron_schedule: string | null;
  cron_last_status: string | null;
  cron_last_run: string | null;
  cron_last_message: string | null;
  settings: {
    daily_summary_enabled: boolean;
    renewal_reminders_enabled?: boolean;
    admin_digest_enabled?: boolean;
    gmail_daily_limit: number;
    reserve_for_codes: number;
  } | null;
  recipients_today: number;
  sent_today: number;
  failed_today: number;
  runs_today: Record<string, number>;
  due_now: number;
};

type LogRow = {
  id: number;
  kind: string;
  ok: boolean;
  created_at: string;
  store_id: number | null;
  recipients: string[] | null;
  subject: string | null;
  error: string | null;
  report_date: string | null;
  trigger: string | null;
};

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

type Search = { [key: string]: string | string[] | undefined };

function param(sp: Search, key: string) {
  const v = sp[key];
  return typeof v === "string" ? v : "";
}

function hrefWith(sp: Search, patch: Record<string, string | number | null>) {
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) next.set(k, v);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") next.delete(k);
    else next.set(k, String(v));
  }
  const qs = next.toString();
  return `/admin/emails${qs ? `?${qs}` : ""}`;
}

export default async function AdminEmailsPage(props: { searchParams: Promise<Search> }) {
  const sp = await props.searchParams;
  const view = param(sp, "view") === "stores" ? "stores" : "log";
  const supabase = await createClient();

  const [{ data: overviewData }, { data: stores }] = await Promise.all([
    supabase.rpc("admin_email_overview"),
    supabase
      .from("stores")
      .select("id, name, plan, subscription_status, is_active")
      .order("name")
      .returns<{ id: number; name: string; plan: string; subscription_status: string; is_active: boolean }[]>(),
  ]);
  const o = (overviewData ?? null) as Overview | null;
  const storeName = new Map((stores ?? []).map((s) => [s.id, s.name]));

  const limit = o?.settings?.gmail_daily_limit ?? 500;
  const reserve = o?.settings?.reserve_for_codes ?? 60;
  const used = o?.recipients_today ?? 0;
  const usedPct = Math.min(100, Math.round((used / limit) * 100));
  const connected = Boolean(o?.scheduler_url && o?.scheduler_has_secret);
  const runs = o?.runs_today ?? {};

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Email Management"
        description="Every email RxSync sends, the daily sales report schedule for each store, and the switches that control them."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Gmail quota used today"
          value={`${used} / ${limit}`}
          hint={`${usedPct}% · reports stop at ${limit - reserve} to keep room for login codes`}
          tone={usedPct >= 85 ? "destructive" : usedPct >= 60 ? "warning" : "default"}
        />
        <MetricCard
          label="Daily reports today"
          value={runs.sent ?? 0}
          hint={`${runs.skipped_no_sales ?? 0} skipped (no sales) · ${runs.failed ?? 0} failed`}
          tone="success"
        />
        <MetricCard
          label="Failed sends today"
          value={o?.failed_today ?? 0}
          hint={`${o?.sent_today ?? 0} emails delivered today`}
          tone={(o?.failed_today ?? 0) > 0 ? "destructive" : "default"}
        />
        <MetricCard label="Due right now" value={o?.due_now ?? 0} hint="Stores whose send time has passed and haven't been processed" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scheduler &amp; switches</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Scheduler</span>
              {connected && o?.cron_active ? (
                <Badge variant="success">Connected</Badge>
              ) : (
                <Badge variant="warning">Not connected</Badge>
              )}
              {o?.cron_schedule ? <span className="text-xs text-muted-foreground">checks every 15 min ({o.cron_schedule})</span> : null}
            </div>
            <div className="text-xs leading-relaxed text-muted-foreground">
              {connected ? (
                <>
                  Calls <code className="font-mono">{o?.scheduler_url}/api/cron/daily-summary</code>
                  <br />
                  Last tick: {o?.cron_last_run ? `${formatDateTime(o.cron_last_run)} · ${o.cron_last_status ?? "?"}` : "not yet"}
                  {o?.cron_last_status === "failed" && o.cron_last_message ? (
                    <span className="block text-destructive">{o.cron_last_message}</span>
                  ) : null}
                </>
              ) : (
                <>
                  Supabase pg_cron needs this site&apos;s URL and the <code>CRON_SECRET</code> to wake the sender every 15 minutes.
                  Set <code>CRON_SECRET</code> in Vercel, redeploy, then press <strong>Connect scheduler</strong> on the live site.
                  A nightly Vercel cron (11:30 PM IST) is the backup either way.
                </>
              )}
            </div>
            <SchedulerActions connected={connected} />
          </div>
          <div className="flex flex-col gap-4 border-t border-dashed border-border pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <MasterSwitch enabled={o?.settings?.daily_summary_enabled ?? true} />
            <AutomationControls
              renewals={o?.settings?.renewal_reminders_enabled ?? true}
              digest={o?.settings?.admin_digest_enabled ?? true}
            />
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>A store gets an email only on days it made at least one sale.</li>
              <li>Send time from 12:00 PM onward = that day&apos;s report. Before 12:00 PM = the full previous day.</li>
              <li>Missed slots are caught up for 3 hours, then dropped (never stale reports). Failed sends retry up to 3 times.</li>
              <li>Owners choose on/off, language and up to 3 extra addresses in Settings → Email Reports.</li>
              <li>Renewal reminders and your brief go out at 10:00 AM IST (retry 1:00 PM). Each reminder stage is sent once per period; snooze a store from its page.</li>
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-1.5 rounded-2xl border border-border/50 bg-muted/60 p-1.5 sm:w-fit">
        {[
          { key: "log", label: "Sent emails" },
          { key: "stores", label: "Store schedules" },
        ].map((tab) => (
          <Link
            key={tab.key}
            href={tab.key === "log" ? "/admin/emails" : "/admin/emails?view=stores"}
            className={cn(
              "flex-1 rounded-xl px-4 py-2 text-center text-xs font-semibold transition-colors sm:flex-none",
              view === tab.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {view === "log" ? (
        <EmailLog sp={sp} storeName={storeName} stores={stores ?? []} />
      ) : (
        <StoreSchedules stores={stores ?? []} />
      )}
    </div>
  );
}

async function EmailLog({
  sp,
  storeName,
  stores,
}: {
  sp: Search;
  storeName: Map<number, string>;
  stores: { id: number; name: string }[];
}) {
  const supabase = await createClient();
  const kind = param(sp, "kind");
  const status = param(sp, "status");
  const q = param(sp, "q").trim();
  const page = Math.max(1, Number(param(sp, "page")) || 1);

  let query = supabase
    .from("email_send_log")
    .select("id, kind, ok, created_at, store_id, recipients, subject, error, report_date, trigger", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (kind) query = query.eq("kind", kind);
  if (status === "sent") query = query.eq("ok", true);
  if (status === "failed") query = query.eq("ok", false);
  if (q) {
    const needle = q.toLowerCase();
    const ids = stores.filter((s) => s.name.toLowerCase().includes(needle)).map((s) => s.id);
    // Matches a store name, or any recipient address containing the text.
    query = ids.length
      ? query.or(`store_id.in.(${ids.join(",")}),recipients.cs.{${needle.replace(/[{},"]/g, "")}}`)
      : query.contains("recipients", [needle]);
  }

  // payload is deliberately not selected (a few KB per row); preview fetches it on demand.
  const { data, count } = await query.returns<LogRow[]>();
  const rows = data ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        <form className="flex flex-wrap items-end gap-2" action="/admin/emails">
          <select name="kind" defaultValue={kind} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
            <option value="">All types</option>
            <option value="daily_summary">Daily sales</option>
            <option value="renewal_reminder">Renewal reminder</option>
            <option value="admin_digest">Admin brief</option>
            <option value="verify">Verify code</option>
            <option value="reset">Reset code</option>
          </select>
          <select name="status" defaultValue={status} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
            <option value="">Any status</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
          </select>
          <Input name="q" defaultValue={q} placeholder="Store name or exact email" className="h-9 w-56" />
          <Button type="submit" size="sm" variant="outline">
            Filter
          </Button>
          {kind || status || q ? (
            <Link href="/admin/emails" className="px-2 text-xs text-muted-foreground hover:underline">
              Clear
            </Link>
          ) : null}
          <PaginationBar
            className="ml-auto"
            page={page}
            totalPages={totalPages}
            totalItems={total}
            pageSize={PAGE_SIZE}
            prevHref={page > 1 ? hrefWith(sp, { page: page - 1 }) : undefined}
            nextHref={page < totalPages ? hrefWith(sp, { page: page + 1 }) : undefined}
            itemLabel="emails"
          />
        </form>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Store</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Subject / error</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    No emails match.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</TableCell>
                    <TableCell>
                      <Badge variant={r.kind === "daily_summary" ? "success" : r.kind === "renewal_reminder" ? "warning" : "secondary"}>{KIND_LABEL[r.kind] ?? r.kind}</Badge>
                    </TableCell>
                    <TableCell className="max-w-[160px] truncate text-sm">
                      {r.store_id ? (
                        <Link href={`/admin/stores/${r.store_id}`} className="hover:underline">
                          {storeName.get(r.store_id) ?? `#${r.store_id}`}
                        </Link>
                      ) : (
                        "—"
                      )}
                      {r.report_date ? <span className="block text-[11px] text-muted-foreground">for {r.report_date}</span> : null}
                    </TableCell>
                    <TableCell className="max-w-[220px] text-xs">
                      {(r.recipients ?? []).length ? (r.recipients ?? []).join(", ") : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="max-w-[320px] text-xs">
                      {r.ok ? (
                        <span className="line-clamp-2">{r.subject ?? (r.kind === "daily_summary" ? "" : "(code email: subject not stored)")}</span>
                      ) : (
                        <span className="line-clamp-2 text-destructive">{r.error ?? "Failed"}</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.trigger ? TRIGGER_LABEL[r.trigger] ?? r.trigger : "Signup / login"}</TableCell>
                    <TableCell>{r.ok ? <Badge variant="success">Sent</Badge> : <Badge variant="destructive">Failed</Badge>}</TableCell>
                    <TableCell className="text-right">
                      <EmailLogActions logId={r.id} ok={r.ok} canPreview={["daily_summary", "renewal_reminder", "admin_digest"].includes(r.kind)} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

async function StoreSchedules({
  stores,
}: {
  stores: { id: number; name: string; plan: string; subscription_status: string; is_active: boolean }[];
}) {
  const supabase = await createClient();
  const since = daysAgo(10);
  const [{ data: settings }, { data: runs }] = await Promise.all([
    supabase
      .from("store_email_settings")
      .select("store_id, daily_summary_enabled, extra_recipients, language, send_time, admin_paused")
      .returns<
        {
          store_id: number;
          daily_summary_enabled: boolean;
          extra_recipients: string[];
          language: string;
          send_time: string;
          admin_paused: boolean;
        }[]
      >(),
    supabase
      .from("daily_summary_runs")
      .select("store_id, report_date, status, error, sales_total")
      .gte("report_date", since)
      .order("report_date", { ascending: false })
      .returns<{ store_id: number; report_date: string; status: string; error: string | null; sales_total: number | null }[]>(),
  ]);

  const settingsBy = new Map((settings ?? []).map((s) => [s.store_id, s]));
  const lastRunBy = new Map<number, NonNullable<typeof runs>[number]>();
  const sentCountBy = new Map<number, number>();
  for (const r of runs ?? []) {
    if (!lastRunBy.has(r.store_id)) lastRunBy.set(r.store_id, r);
    if (r.status === "sent") sentCountBy.set(r.store_id, (sentCountBy.get(r.store_id) ?? 0) + 1);
  }

  const RUN_BADGE: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
    sent: { label: "Sent", variant: "success" },
    skipped_no_sales: { label: "No sales, skipped", variant: "secondary" },
    failed: { label: "Failed", variant: "destructive" },
    sending: { label: "Sending…", variant: "warning" },
  };

  return (
    <Card>
      <CardContent className="overflow-x-auto pt-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Store</TableHead>
              <TableHead>Owner setting</TableHead>
              <TableHead>Language</TableHead>
              <TableHead>Extra recipients</TableHead>
              <TableHead>Send time (IST) · admin switch</TableHead>
              <TableHead>Last report</TableHead>
              <TableHead className="text-right">Send</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stores.map((store) => {
              const s = settingsBy.get(store.id);
              const sendTime = (s?.send_time ?? "23:00:00").slice(0, 5);
              const run = lastRunBy.get(store.id);
              const badge = run ? RUN_BADGE[run.status] : null;
              const inactive = !store.is_active || !["active", "trial"].includes(store.subscription_status);
              return (
                <TableRow key={store.id} className={inactive ? "opacity-60" : undefined}>
                  <TableCell className="text-sm font-medium">
                    <Link href={`/admin/stores/${store.id}`} className="hover:underline">
                      {store.name}
                    </Link>
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {store.plan} · {store.subscription_status}
                      {inactive ? " · not sent (store not in good standing)" : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    {s?.daily_summary_enabled === false ? <Badge variant="secondary">Owner turned off</Badge> : <Badge variant="success">On</Badge>}
                  </TableCell>
                  <TableCell className="text-sm">{LANG_LABEL[s?.language ?? "en"]}</TableCell>
                  <TableCell className="max-w-[200px] text-xs">
                    {s?.extra_recipients?.length ? s.extra_recipients.join(", ") : <span className="text-muted-foreground">Owner only</span>}
                  </TableCell>
                  <TableCell>
                    <SendTimeSelect storeId={store.id} sendTime={sendTime} paused={s?.admin_paused ?? false} />
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {sendTime >= "12:00" ? `Reports that day, sent ${timeLabel(sendTime)}` : `Reports the previous day, sent ${timeLabel(sendTime)}`}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    {run && badge ? (
                      <>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                        <span className="mt-1 block text-muted-foreground">
                          {run.report_date}
                          {run.sales_total ? ` · ₹${Math.round(run.sales_total).toLocaleString("en-IN")}` : ""}
                          {` · ${sentCountBy.get(store.id) ?? 0} sent in 10 days`}
                        </span>
                        {run.status === "failed" && run.error ? <span className="block text-destructive">{run.error}</span> : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Nothing yet</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <StoreSendMenu storeId={store.id} storeName={store.name} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
