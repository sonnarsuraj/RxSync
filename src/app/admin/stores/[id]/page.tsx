import Link from "next/link";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { notFound, redirect } from "next/navigation";
import { Check, Mail, MessageCircle, Phone, X } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { computeStoreHealth, nudgeMessage, type HealthLevel } from "@/lib/admin-health";
import { paidPeriodState, PAYMENT_GRACE_DAYS } from "@/lib/auth/account-access";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { addDays, istDate, renewalStageFor } from "@/lib/renewals/stages";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { StoreRowActions } from "../../store-row-actions";
import { ImpersonateButton } from "../impersonate-button";
import { StoreNotes } from "./store-notes";
import { AdminSignOutDeviceButton } from "./admin-sign-out-device-button";
import { getPlanLimits } from "@/lib/plans";
import { isoAgo, minutesSince } from "@/lib/device-info";
import { SnoozeReminders } from "./snooze-reminders";

// One page per store for support calls: who they are, how they're doing,
// what they pay, what we've sent them, and our private notes.

const LEVEL_BADGE: Record<HealthLevel, { label: string; variant: "success" | "warning" | "destructive" }> = {
  healthy: { label: "Healthy", variant: "success" },
  watch: { label: "Watch", variant: "warning" },
  at_risk: { label: "At risk", variant: "destructive" },
};

const STAGE_LABEL: Record<string, string> = {
  trial_3d: "Trial ends in 3 days",
  trial_1d: "Trial ends tomorrow/today",
  trial_ended: "Trial ended",
  due_soon: "Renewal due soon",
  due_today: "Renewal due today",
  grace: "Payment pending (grace)",
  final_warning: "Final warning",
  lapsed: "Access paused",
};

const ROLE_LABEL: Record<string, string> = { owner: "Owner", pharmacist: "Pharmacist", accountant: "Accountant", staff: "Staff" };

type Store = {
  id: number;
  name: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  plan: string;
  plan_term: string | null;
  subscription_status: string;
  is_active: boolean;
  trial_ends_at: string | null;
  paid_until: string | null;
  closed_at: string | null;
  close_reason: string | null;
  created_at: string;
};

// A server component renders once per request; read the clock in a helper
// (keeps the react-hooks purity rule satisfied, same as the emails page).
function requestTime() {
  return Date.now();
}

function daysAgo(iso: string | null, now: number) {
  return iso ? Math.floor((now - Date.parse(iso)) / 86_400_000) : null;
}

function relDays(n: number | null) {
  if (n === null) return "never";
  return n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}

export default async function AdminStoreDetailPage(props: { params: Promise<{ id: string }> }) {
  const viewer = await getCurrentProfile(true);
  if (viewer?.role !== "platform_admin") redirect("/dashboard");

  const { id } = await props.params;
  const storeId = Number(id);
  if (!Number.isInteger(storeId) || storeId <= 0) notFound();

  const admin = createAdminClient();
  const { data: store } = await admin
    .from("stores")
    .select("id, name, gstin, phone, address, plan, plan_term, subscription_status, is_active, trial_ends_at, paid_until, closed_at, close_reason, created_at")
    .eq("id", storeId)
    .maybeSingle<Store>();
  if (!store) notFound();

  // Server-rendered snapshot: day-level figures, read once per request.
  const now = requestTime();
  const since30 = new Date(now - 30 * 86_400_000).toISOString();
  const today = istDate();

  const [
    { data: activityRows },
    { data: team },
    { data: sales30 },
    { data: payments },
    { data: reminders },
    { data: emails },
    { data: feedback },
    { data: audit },
    { data: notes },
    { data: emailSettings },
    { data: platformSettings },
  ] = await Promise.all([
    admin.rpc("ops_store_activity"),
    admin.from("profiles").select("id, full_name, role, phone, is_active, created_at").eq("store_id", storeId).order("created_at"),
    // Paged: one request returns at most 1,000 rows, which would understate a busy store's last 30 days.
    fetchAllRows<{ sale_date: string; total: number }>((from, to) =>
      admin
        .from("sales")
        .select("sale_date, total")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", since30)
        .order("id")
        .range(from, to)
        .returns<{ sale_date: string; total: number }[]>(),
    ),
    admin
      .from("subscription_payments")
      .select("id, receipt_number, amount, method, paid_on, period_start, period_end, voided_at")
      .eq("store_id", storeId)
      .order("paid_on", { ascending: false })
      .limit(6),
    admin.from("renewal_reminders").select("stage, period_end, sent_at").eq("store_id", storeId).order("sent_at", { ascending: false }).limit(8),
    admin
      .from("email_send_log")
      .select("id, kind, ok, created_at, subject, error, trigger")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(8),
    admin.from("feedback").select("id, title, status, priority, created_at").eq("store_id", storeId).order("created_at", { ascending: false }).limit(5),
    admin.from("audit_logs").select("id, action, created_at, details").eq("store_id", storeId).order("created_at", { ascending: false }).limit(12),
    admin.from("admin_store_notes").select("id, body, created_at, created_by").eq("store_id", storeId).order("created_at", { ascending: false }).limit(50),
    admin
      .from("store_email_settings")
      .select("daily_summary_enabled, language, send_time, admin_paused, reminders_snoozed_until")
      .eq("store_id", storeId)
      .maybeSingle<{ daily_summary_enabled: boolean; language: string; send_time: string; admin_paused: boolean; reminders_snoozed_until: string | null }>(),
    admin.from("email_platform_settings").select("renewal_reminders_enabled").eq("id", 1).maybeSingle<{ renewal_reminders_enabled: boolean }>(),
  ]);

  // Logins (email + last sign-in) for the team, and note authors.
  const userIds = new Set<string>([...(team ?? []).map((m) => m.id), ...(notes ?? []).map((n) => n.created_by).filter(Boolean)]);
  const users = new Map<string, { email: string | null; lastSignIn: string | null }>();
  await Promise.all(
    [...userIds].map(async (uid) => {
      const { data } = await admin.auth.admin.getUserById(uid);
      users.set(uid, { email: data.user?.email ?? null, lastSignIn: data.user?.last_sign_in_at ?? null });
    }),
  );
  const authorNames = new Map<string, string>();
  for (const uid of (notes ?? []).map((n) => n.created_by).filter(Boolean) as string[]) {
    authorNames.set(uid, users.get(uid)?.email?.split("@")[0] ?? "admin");
  }

  // Devices signed in right now (a session unseen for 5 minutes counts as gone, same as the app).
  const { data: liveSessions } = await admin
    .from("user_sessions")
    .select("id, user_id, device_class, device_label, last_seen_at")
    .eq("store_id", storeId)
    .is("revoked_at", null)
    .gte("last_seen_at", isoAgo(5 * 60 * 1000))
    .order("last_seen_at", { ascending: false })
    .returns<{ id: string; user_id: string; device_class: "desktop" | "mobile"; device_label: string; last_seen_at: string }[]>();
  const staffAllowed = getPlanLimits(store).staffLogins;
  const blockedStaff = staffAllowed ? 0 : (team ?? []).filter((m) => m.role !== "owner" && m.is_active).length;

  const owner = (team ?? []).find((m) => m.role === "owner");
  const ownerEmail = owner ? users.get(owner.id)?.email ?? null : null;
  const ownerLastLogin = owner ? users.get(owner.id)?.lastSignIn ?? null : null;

  const a = ((activityRows ?? []) as { store_id: number; last_sale_at: string | null; sales_7d: number; sales_prev_7d: number; sales_total: number; medicines_count: number; stocked_medicines: number; customers_count: number; open_tickets: number }[]).find(
    (r) => Number(r.store_id) === storeId,
  );
  const health = computeStoreHealth(
    {
      createdAt: store.created_at,
      subscriptionStatus: store.subscription_status,
      trialEndsAt: store.trial_ends_at,
      lastSaleAt: a?.last_sale_at ?? null,
      sales7d: Number(a?.sales_7d ?? 0),
      salesPrev7d: Number(a?.sales_prev_7d ?? 0),
      salesTotal: Number(a?.sales_total ?? 0),
      medicinesCount: Number(a?.medicines_count ?? 0),
      stockedMedicines: Number(a?.stocked_medicines ?? 0),
      customersCount: Number(a?.customers_count ?? 0),
      openTickets: Number(a?.open_tickets ?? 0),
      lastLoginAt: ownerLastLogin,
    },
    now,
  );

  // 30-day sales by IST day
  const byDay = new Map<string, { total: number; bills: number }>();
  for (let i = 29; i >= 0; i--) byDay.set(addDays(today, -i), { total: 0, bills: 0 });
  for (const s of sales30 ?? []) {
    const d = byDay.get(istDate(s.sale_date));
    if (d) {
      d.total += Number(s.total);
      d.bills += 1;
    }
  }
  const days = [...byDay.entries()];
  const maxDay = Math.max(1, ...days.map(([, d]) => d.total));
  const total30 = days.reduce((n, [, d]) => n + d.total, 0);
  const bills30 = days.reduce((n, [, d]) => n + d.bills, 0);

  // Subscription state
  const isTrial = store.subscription_status === "trial";
  const isPaidPro = store.subscription_status === "active" && store.plan === "pro" && store.paid_until;
  const period = isPaidPro ? paidPeriodState(store.paid_until as string) : null;
  const trialLeft = isTrial && store.trial_ends_at ? Math.ceil((Date.parse(store.trial_ends_at) - now) / 86_400_000) : null;
  const dueToday = renewalStageFor(store, today, now);
  const snoozed = !!emailSettings?.reminders_snoozed_until && emailSettings.reminders_snoozed_until >= today;
  const remindersOn = platformSettings?.renewal_reminders_enabled ?? true;
  const dueTodaySent = dueToday && (reminders ?? []).some((r) => r.stage === dueToday.stage && r.period_end === dueToday.periodEnd);

  const phoneOk = store.phone && isPlausiblePhone(store.phone);
  const lastSaleDays = daysAgo(a?.last_sale_at ?? null, now);
  const sales7 = Number(a?.sales_7d ?? 0);
  const salesPrev7 = Number(a?.sales_prev_7d ?? 0);

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 pb-10">
      {/* Header */}
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold tracking-tight">{store.name}</h1>
              <Badge variant={store.plan === "pro" ? "success" : "secondary"}>{store.plan === "pro" ? "Pro" : "Free"}</Badge>
              <Badge variant={store.subscription_status === "active" ? "success" : store.subscription_status === "trial" ? "warning" : "destructive"}>
                {store.subscription_status}
              </Badge>
              {!store.is_active ? <Badge variant="destructive">Suspended</Badge> : null}
              {store.closed_at ? <Badge variant="destructive">Closed</Badge> : null}
              <Badge variant={LEVEL_BADGE[health.level].variant}>
                {LEVEL_BADGE[health.level].label} · {health.score}
              </Badge>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {owner?.full_name ?? "No owner"}
              {ownerEmail ? ` · ${ownerEmail}` : ""}
              {store.phone ? ` · ${store.phone}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Joined {formatDate(store.created_at)} ({relDays(daysAgo(store.created_at, now))}) · owner last login {relDays(daysAgo(ownerLastLogin, now))}
              {store.gstin ? ` · GSTIN ${store.gstin}` : ""}
            </p>
            {store.closed_at ? (
              <p className="mt-1 text-xs text-destructive">
                Closed {formatDate(store.closed_at)}
                {store.close_reason ? `: ${store.close_reason}` : ""}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {phoneOk ? (
              <>
                <a
                  href={buildWhatsAppShareUrl(store.phone as string, nudgeMessage(store.name, health))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                </a>
                <a href={`tel:${store.phone}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted">
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
              </>
            ) : null}
            {ownerEmail ? (
              <a href={`mailto:${ownerEmail}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted">
                <Mail className="h-3.5 w-3.5" /> Email
              </a>
            ) : null}
            <ImpersonateButton storeId={String(store.id)} />
            <StoreRowActions store={{ ...store, owner_email: ownerEmail }} />
          </div>
        </CardContent>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Last sale"
          value={lastSaleDays === null ? "Never" : relDays(lastSaleDays)}
          hint={a?.last_sale_at ? formatDateTime(a.last_sale_at) : "No bills yet"}
          tone={lastSaleDays === null || lastSaleDays > 3 ? "warning" : "success"}
        />
        <MetricCard
          label="Bills this week"
          value={sales7}
          hint={salesPrev7 ? `${salesPrev7} the week before` : "No bills the week before"}
          tone={salesPrev7 >= 10 && sales7 <= salesPrev7 * 0.5 ? "destructive" : "default"}
        />
        <MetricCard label="Sales, last 30 days" value={formatCurrency(total30)} hint={`${bills30} bills · ${Number(a?.sales_total ?? 0)} bills all-time`} />
        <MetricCard
          label="Catalogue & customers"
          value={`${Number(a?.medicines_count ?? 0)} / ${Number(a?.customers_count ?? 0)}`}
          hint={`${Number(a?.stocked_medicines ?? 0)} medicines in stock · ${Number(a?.open_tickets ?? 0)} open tickets`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          {/* Sales chart */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Daily sales, last 30 days</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex h-36 items-end gap-[3px]">
                {days.map(([date, d]) => (
                  <div key={date} className="group relative flex h-full flex-1 items-end" title={`${formatDate(date)}: ${formatCurrency(d.total)} · ${d.bills} bills`}>
                    <div
                      className={cn("w-full rounded-t-sm", d.total > 0 ? "bg-primary/80 group-hover:bg-primary" : "bg-muted")}
                      style={{ height: `${d.total > 0 ? Math.max(4, (d.total / maxDay) * 100) : 3}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
                <span>{formatDate(days[0][0])}</span>
                <span>Today</span>
              </div>
            </CardContent>
          </Card>

          {/* Health */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Health &amp; setup</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why this score</p>
                {health.reasons.length ? (
                  <ul className="list-disc space-y-1 pl-4 text-sm">
                    {health.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-success">Nothing to flag. This store is using RxSync well.</p>
                )}
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Setup</p>
                <ul className="space-y-1.5 text-sm">
                  {health.setupSteps.map((s) => (
                    <li key={s.label} className="flex items-center gap-2">
                      {s.done ? <Check className="h-4 w-4 text-success" /> : <X className="h-4 w-4 text-muted-foreground" />}
                      <span className={s.done ? "" : "text-muted-foreground"}>{s.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          {/* Team */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Team ({(team ?? []).length})</CardTitle>
              {blockedStaff > 0 ? (
                <p className="text-xs text-warning">
                  6-month package: {blockedStaff} staff login{blockedStaff > 1 ? "s are" : " is"} blocked until the store moves to the 12-month plan.
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="flex flex-col">
              {(team ?? []).map((m) => {
                const u = users.get(m.id);
                const devices = (liveSessions ?? []).filter((d) => d.user_id === m.id);
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border py-2.5 text-sm first:border-t-0">
                    <span>
                      <span className="font-medium">{m.full_name}</span>
                      <span className="text-muted-foreground"> · {ROLE_LABEL[m.role] ?? m.role}</span>
                      {!m.is_active ? <Badge variant="secondary" className="ml-2">Inactive</Badge> : null}
                      <span className="block text-xs text-muted-foreground">{u?.email ?? "—"}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">last login {relDays(daysAgo(u?.lastSignIn ?? null, now))}</span>
                    {devices.length > 0 ? (
                      <div className="flex w-full flex-col gap-1.5 pt-1">
                        {devices.map((d) => (
                          <div key={d.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs">
                            <span>
                              <span className="font-medium">{d.device_label || (d.device_class === "mobile" ? "Phone / tablet" : "Computer")}</span>
                              <span className="text-muted-foreground"> · {d.device_class === "mobile" ? "phone" : "computer"} · active {minutesSince(d.last_seen_at)} min ago</span>
                            </span>
                            <AdminSignOutDeviceButton sessionId={d.id} />
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Activity */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Recent activity</CardTitle>
              <Link href="/admin/audit-logs" className="text-xs text-muted-foreground hover:underline">
                All audit logs →
              </Link>
            </CardHeader>
            <CardContent className="flex flex-col">
              {(audit ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No recorded actions yet.</p>
              ) : (
                (audit ?? []).map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 border-t border-dashed border-border py-2 text-sm first:border-t-0">
                    <span className="truncate">{l.action.replace(/[._]/g, " ")}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(l.created_at)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          {/* Subscription */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Subscription</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {isTrial ? (
                <p>
                  Free trial{" "}
                  {store.trial_ends_at && Date.parse(store.trial_ends_at) <= now
                    ? "has ended"
                    : trialLeft !== null && trialLeft <= 1
                      ? "ends within a day"
                      : `ends in ${trialLeft} days`}
                  {store.trial_ends_at ? <span className="text-muted-foreground"> ({formatDate(store.trial_ends_at)})</span> : null}
                </p>
              ) : isPaidPro && period ? (
                <p>
                  {store.plan_term === "6m" ? "6-month package · " : store.plan_term === "12m" ? "12-month package · " : null}
                  Paid until <strong>{formatDate(store.paid_until as string)}</strong>{" "}
                  <span className={cn("text-xs", period.lockedOut ? "text-destructive" : period.inGrace ? "text-warning" : "text-muted-foreground")}>
                    {period.lockedOut
                      ? `· locked out since ${formatDate(addDays((store.paid_until as string).slice(0, 10), PAYMENT_GRACE_DAYS + 1))}`
                      : period.inGrace
                        ? `· in grace, ${PAYMENT_GRACE_DAYS + period.daysLeft} days left`
                        : `· ${period.daysLeft} days left`}
                  </span>
                </p>
              ) : (
                <p className="text-muted-foreground">{store.plan === "pro" ? "Pro with no expiry date" : "Free plan, never expires"}</p>
              )}

              <div className="rounded-lg bg-muted/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Renewal reminders</span>
                  <SnoozeReminders storeId={store.id} snoozedUntil={emailSettings?.reminders_snoozed_until && emailSettings.reminders_snoozed_until >= today ? emailSettings.reminders_snoozed_until : null} />
                </div>
                <p className="mt-2 text-xs">
                  {!dueToday
                    ? "Nothing due today."
                    : dueTodaySent
                      ? `Today: "${STAGE_LABEL[dueToday.stage]}" already sent ✓`
                      : snoozed
                        ? `Today: "${STAGE_LABEL[dueToday.stage]}" held back (snoozed)`
                        : !remindersOn
                          ? `Today: "${STAGE_LABEL[dueToday.stage]}" not sent (reminders are switched off in Emails)`
                          : `Today: "${STAGE_LABEL[dueToday.stage]}" sends at 10:00 AM IST (retry 1:00 PM)`}
                </p>
                {(reminders ?? []).length ? (
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {(reminders ?? []).map((r) => (
                      <li key={`${r.stage}-${r.period_end}`}>
                        {formatDateTime(r.sent_at)} · {STAGE_LABEL[r.stage] ?? r.stage}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payments</p>
                {(payments ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No payments recorded. Use the ⋯ menu above → Record payment.</p>
                ) : (
                  (payments ?? []).map((p) => (
                    <Link
                      key={p.id}
                      href={`/subscription-receipt/${p.id}`}
                      className={cn("flex items-center justify-between gap-2 border-t border-dashed border-border py-2 first:border-t-0 hover:bg-muted/40", p.voided_at && "line-through opacity-60")}
                    >
                      <span>
                        {formatCurrency(Number(p.amount))} <span className="text-xs text-muted-foreground">· {p.method.replace("_", " ")}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(p.period_start)} → {formatDate(p.period_end)}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground">{p.receipt_number}</span>
                    </Link>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          {/* Notes */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Support notes</CardTitle>
            </CardHeader>
            <CardContent>
              <StoreNotes
                storeId={store.id}
                notes={(notes ?? []).map((n) => ({ id: n.id, body: n.body, created_at: n.created_at, author: n.created_by ? authorNames.get(n.created_by) ?? null : null }))}
              />
            </CardContent>
          </Card>

          {/* Emails */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Emails</CardTitle>
              <Link href={`/admin/emails?q=${encodeURIComponent(store.name)}`} className="text-xs text-muted-foreground hover:underline">
                All →
              </Link>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <p className="text-xs text-muted-foreground">
                Daily report: {emailSettings?.daily_summary_enabled === false ? "owner turned off" : emailSettings?.admin_paused ? "paused by admin" : `on, ${(emailSettings?.send_time ?? "23:00").slice(0, 5)} IST`}
                {` · ${({ en: "English", hi: "Hindi", mr: "Marathi" } as Record<string, string>)[emailSettings?.language ?? "en"]}`}
              </p>
              {(emails ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">Nothing sent yet.</p>
              ) : (
                (emails ?? []).map((e) => (
                  <div key={e.id} className="flex items-start justify-between gap-2 border-t border-dashed border-border pt-2">
                    <span className="min-w-0">
                      <span className="line-clamp-1">{e.ok ? e.subject : e.error}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(e.created_at)}</span>
                    </span>
                    {e.ok ? <Badge variant="success">Sent</Badge> : <Badge variant="destructive">Failed</Badge>}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Feedback */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Feedback</CardTitle>
              <Link href="/admin/feedback" className="text-xs text-muted-foreground hover:underline">
                Inbox →
              </Link>
            </CardHeader>
            <CardContent className="flex flex-col text-sm">
              {(feedback ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No feedback from this store.</p>
              ) : (
                (feedback ?? []).map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 border-t border-dashed border-border py-2 first:border-t-0">
                    <span className="min-w-0">
                      <span className="line-clamp-1">{f.title}</span>
                      <span className="text-xs text-muted-foreground">{formatDate(f.created_at)} · {f.priority}</span>
                    </span>
                    <Badge variant={f.status === "resolved" ? "success" : "warning"}>{f.status.replace("_", " ")}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
