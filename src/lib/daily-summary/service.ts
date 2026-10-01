import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { renderDailySummaryEmail } from "./template";
import type { DailySummaryData, DailySummaryPayload, SummaryLocale } from "./types";

// Daily sales summary orchestration. Everything here runs with the service
// role: callers (cron route, admin + owner server actions) authorize first.

export const SUMMARY_KIND = "daily_summary";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export type SummaryTrigger = "cron" | "admin_send" | "admin_test" | "admin_resend" | "owner_sample";

function istDateString(date = new Date()) {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function istDayStart(reportDate: string) {
  return new Date(`${reportDate}T00:00:00+05:30`);
}

function addDays(reportDate: string, days: number) {
  const d = new Date(`${reportDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function asLocale(value: string | null | undefined): SummaryLocale {
  return value === "hi" || value === "mr" ? value : "en";
}

// --- Gmail budget -----------------------------------------------------------

export async function getGmailBudget() {
  const admin = createAdminClient();
  const dayStart = istDayStart(istDateString()).toISOString();
  const [{ data: settings }, { data: rows }] = await Promise.all([
    admin
      .from("email_platform_settings")
      .select("daily_summary_enabled, gmail_daily_limit, reserve_for_codes")
      .eq("id", 1)
      .maybeSingle<{ daily_summary_enabled: boolean; gmail_daily_limit: number; reserve_for_codes: number }>(),
    admin.from("email_send_log").select("recipient_count").eq("ok", true).gte("created_at", dayStart).returns<{ recipient_count: number }[]>(),
  ]);
  const used = (rows ?? []).reduce((sum, r) => sum + (r.recipient_count ?? 1), 0);
  const limit = settings?.gmail_daily_limit ?? 500;
  const reserve = settings?.reserve_for_codes ?? 60;
  return {
    enabled: settings?.daily_summary_enabled ?? true,
    used,
    limit,
    reserve,
    // What report emails may still use today without eating into the code reserve.
    available: Math.max(0, limit - reserve - used),
  };
}

// --- Recipients ---------------------------------------------------------------

export async function getStoreRecipients(storeId: number, extra: string[] = []) {
  const admin = createAdminClient();
  const { data: owners } = await admin
    .from("profiles")
    .select("id")
    .eq("store_id", storeId)
    .eq("role", "owner")
    .eq("is_active", true)
    .returns<{ id: string }[]>();

  const emails = new Set<string>();
  for (const owner of owners ?? []) {
    const { data } = await admin.auth.admin.getUserById(owner.id);
    const email = data.user?.email?.trim().toLowerCase();
    if (email) emails.add(email);
  }
  for (const e of extra) {
    const email = e.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return [...emails];
}

// --- Data -------------------------------------------------------------------

export async function buildSummaryPayload(params: {
  storeId: number;
  storeName: string;
  reportDate: string;
  periodStart: Date;
  periodEnd: Date;
  locale: SummaryLocale;
  isSample?: boolean;
}): Promise<DailySummaryPayload> {
  const { data, error } = await createAdminClient().rpc("daily_summary_data", {
    p_store_id: params.storeId,
    p_from: params.periodStart.toISOString(),
    p_to: params.periodEnd.toISOString(),
  });
  if (error || !data) throw new Error(`Could not load summary data: ${error?.message ?? "empty"}`);
  return {
    data: data as DailySummaryData,
    meta: {
      storeName: params.storeName,
      reportDate: params.reportDate,
      periodStart: params.periodStart.toISOString(),
      periodEnd: params.periodEnd.toISOString(),
      locale: params.locale,
      isSample: params.isSample || undefined,
    },
  };
}

export function renderSummary(payload: DailySummaryPayload, recipients: string[]) {
  const base = getAppBaseUrl();
  return renderDailySummaryEmail({
    payload,
    recipients,
    dashboardUrl: `${base}/dashboard`,
    settingsUrl: `${base}/dashboard/settings?tab=emails`,
  });
}

async function deliver(params: {
  payload: DailySummaryPayload;
  recipients: string[];
  storeId: number;
  trigger: SummaryTrigger;
}) {
  const { subject, html, text } = renderSummary(params.payload, params.recipients);
  return sendEmail({
    to: params.recipients,
    subject,
    html,
    text,
    log: {
      kind: SUMMARY_KIND,
      storeId: params.storeId,
      reportDate: params.payload.meta.reportDate,
      locale: params.payload.meta.locale,
      trigger: params.trigger,
      payload: params.payload,
    },
  });
}

// --- Scheduled run ------------------------------------------------------------

type DueRow = {
  store_id: number;
  store_name: string;
  report_date: string;
  period_start: string;
  period_end: string;
  language: string;
  extra_recipients: string[];
};

export type RunResult = { due: number; sent: number; skipped: number; failed: number; deferred: number; notes: string[] };

export async function runDueDailySummaries(options: { deadline: number }): Promise<RunResult> {
  const admin = createAdminClient();
  const result: RunResult = { due: 0, sent: 0, skipped: 0, failed: 0, deferred: 0, notes: [] };

  const budget = await getGmailBudget();
  if (!budget.enabled) {
    result.notes.push("Daily summaries are switched off platform-wide.");
    return result;
  }

  const { data: due, error } = await admin.rpc("daily_summary_due", { p_now: new Date().toISOString() });
  if (error) throw new Error(`daily_summary_due failed: ${error.message}`);
  const rows = (due ?? []) as DueRow[];
  result.due = rows.length;
  let available = budget.available;

  for (const row of rows) {
    // Leave headroom under the platform's function time limit; anything left
    // is picked up by the next 15-minute tick (it stays "due").
    if (Date.now() > options.deadline) {
      result.deferred++;
      continue;
    }

    const { data: runId } = await admin.rpc("claim_daily_summary", {
      p_store_id: row.store_id,
      p_report_date: row.report_date,
    });
    if (!runId) continue; // another worker owns it

    const finish = (patch: Record<string, unknown>) =>
      admin.from("daily_summary_runs").update({ ...patch, finished_at: new Date().toISOString() }).eq("id", runId);

    try {
      const payload = await buildSummaryPayload({
        storeId: row.store_id,
        storeName: row.store_name,
        reportDate: row.report_date,
        periodStart: new Date(row.period_start),
        periodEnd: new Date(row.period_end),
        locale: asLocale(row.language),
      });
      const salesCount = Number(payload.data.sales.count) || 0;
      const salesTotal = Number(payload.data.sales.total) || 0;

      // The core rule: no sale that day = no email.
      if (salesCount === 0) {
        await finish({ status: "skipped_no_sales", sales_count: 0, sales_total: 0 });
        result.skipped++;
        continue;
      }

      const recipients = await getStoreRecipients(row.store_id, row.extra_recipients ?? []);
      if (recipients.length === 0) {
        await finish({ status: "failed", error: "No owner email address found", sales_count: salesCount, sales_total: salesTotal });
        result.failed++;
        continue;
      }
      if (recipients.length > available) {
        await finish({ status: "failed", error: "Gmail daily limit reached; held back to keep room for login codes", sales_count: salesCount, sales_total: salesTotal });
        result.failed++;
        result.notes.push("Gmail budget exhausted for today.");
        continue;
      }

      const sent = await deliver({ payload, recipients, storeId: row.store_id, trigger: "cron" });
      if (sent.ok) available -= recipients.length;
      await finish({
        status: sent.ok ? "sent" : "failed",
        error: sent.ok ? null : sent.error ?? "Send failed",
        email_log_id: sent.logId,
        sales_count: salesCount,
        sales_total: salesTotal,
      });
      if (sent.ok) result.sent++;
      else result.failed++;
    } catch (err) {
      await finish({ status: "failed", error: (err instanceof Error ? err.message : String(err)).slice(0, 500) });
      result.failed++;
    }
  }

  return result;
}

// --- Manual sends (admin "send now" / "test to me", owner "sample") -----------

export async function sendSummaryNow(params: {
  storeId: number;
  day: "today" | "yesterday";
  trigger: SummaryTrigger;
  // Override recipients (test-to-me / owner sample). Omit = the store's real list.
  to?: string[];
}): Promise<{ ok: boolean; error?: string; salesCount?: number }> {
  const admin = createAdminClient();
  const [{ data: store }, { data: settings }] = await Promise.all([
    admin.from("stores").select("id, name").eq("id", params.storeId).maybeSingle<{ id: number; name: string }>(),
    admin
      .from("store_email_settings")
      .select("language, extra_recipients")
      .eq("store_id", params.storeId)
      .maybeSingle<{ language: string; extra_recipients: string[] }>(),
  ]);
  if (!store) return { ok: false, error: "Store not found." };

  const today = istDateString();
  const reportDate = params.day === "today" ? today : addDays(today, -1);
  const periodStart = istDayStart(reportDate);
  const periodEnd = params.day === "today" ? new Date() : istDayStart(today);

  const recipients = params.to?.length ? params.to : await getStoreRecipients(store.id, settings?.extra_recipients ?? []);
  if (recipients.length === 0) return { ok: false, error: "This store has no owner email address." };

  const budget = await getGmailBudget();
  if (recipients.length > budget.available) {
    return { ok: false, error: "Today's Gmail sending limit is nearly used up. Try again tomorrow." };
  }

  const payload = await buildSummaryPayload({
    storeId: store.id,
    storeName: store.name,
    reportDate,
    periodStart,
    periodEnd,
    locale: asLocale(settings?.language),
    isSample: params.trigger !== "admin_send",
  });
  const sent = await deliver({ payload, recipients, storeId: store.id, trigger: params.trigger });
  return sent.ok
    ? { ok: true, salesCount: Number(payload.data.sales.count) || 0 }
    : { ok: false, error: sent.error ?? "Sending failed." };
}

// --- Log-based preview / resend -----------------------------------------------

type LogRow = {
  id: number;
  kind: string;
  ok: boolean;
  store_id: number | null;
  recipients: string[] | null;
  report_date: string | null;
  trigger: string | null;
  payload: DailySummaryPayload | null;
};

async function getLogRow(logId: number) {
  const { data } = await createAdminClient()
    .from("email_send_log")
    .select("id, kind, ok, store_id, recipients, report_date, trigger, payload")
    .eq("id", logId)
    .maybeSingle<LogRow>();
  return data;
}

export async function renderLoggedEmail(logId: number): Promise<{ html: string; subject: string } | { error: string }> {
  const row = await getLogRow(logId);
  if (!row) return { error: "Email not found." };
  if (row.kind !== SUMMARY_KIND || !row.payload) {
    return { error: "Only daily sales emails can be previewed. Login codes are never stored." };
  }
  const { html, subject } = renderSummary(row.payload, row.recipients ?? []);
  return { html, subject };
}

export async function resendLoggedEmail(logId: number): Promise<{ ok: boolean; error?: string }> {
  const row = await getLogRow(logId);
  if (!row) return { ok: false, error: "Email not found." };
  if (row.kind !== SUMMARY_KIND || !row.payload || !row.store_id) {
    return { ok: false, error: "Only daily sales emails can be resent from here." };
  }
  const recipients = row.recipients?.length ? row.recipients : await getStoreRecipients(row.store_id);
  const budget = await getGmailBudget();
  if (recipients.length > budget.available) return { ok: false, error: "Today's Gmail sending limit is nearly used up." };

  const sent = await deliver({ payload: row.payload, recipients, storeId: row.store_id, trigger: "admin_resend" });

  // A resent scheduled email settles that day's run, so the cron stops retrying it.
  if (sent.ok && row.trigger === "cron" && row.report_date) {
    await createAdminClient()
      .from("daily_summary_runs")
      .update({ status: "sent", error: null, email_log_id: sent.logId, finished_at: new Date().toISOString() })
      .eq("store_id", row.store_id)
      .eq("report_date", row.report_date);
  }
  return sent.ok ? { ok: true } : { ok: false, error: sent.error ?? "Sending failed." };
}
