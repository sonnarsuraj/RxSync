import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getGmailBudget, renderSummary, SUMMARY_KIND } from "@/lib/daily-summary/service";
import { RENEWAL_KIND, renderRenewal } from "@/lib/renewals/service";
import { DIGEST_KIND, renderDigest } from "@/lib/admin-digest/service";
import type { DailySummaryPayload } from "@/lib/daily-summary/types";
import type { RenewalPayload } from "@/lib/renewals/template";
import type { DigestPayload } from "@/lib/admin-digest/template";

// Preview + resend for every email kind that stores its payload. Login-code
// emails never store one (the code is a secret), so they can't be previewed.

export const PREVIEWABLE_KINDS = [SUMMARY_KIND, RENEWAL_KIND, DIGEST_KIND];

type LogRow = {
  id: number;
  kind: string;
  store_id: number | null;
  recipients: string[] | null;
  report_date: string | null;
  trigger: string | null;
  payload: unknown;
};

async function getLogRow(logId: number) {
  const { data } = await createAdminClient()
    .from("email_send_log")
    .select("id, kind, store_id, recipients, report_date, trigger, payload")
    .eq("id", logId)
    .maybeSingle<LogRow>();
  return data;
}

function render(row: LogRow): { subject: string; html: string; text: string } | null {
  if (!row.payload) return null;
  if (row.kind === SUMMARY_KIND) return renderSummary(row.payload as DailySummaryPayload, row.recipients ?? []);
  if (row.kind === RENEWAL_KIND) return renderRenewal(row.payload as RenewalPayload);
  if (row.kind === DIGEST_KIND) return renderDigest(row.payload as DigestPayload);
  return null;
}

export async function renderLoggedEmail(logId: number): Promise<{ html: string; subject: string } | { error: string }> {
  const row = await getLogRow(logId);
  if (!row) return { error: "Email not found." };
  const out = render(row);
  if (!out) return { error: "This email can't be previewed. Login codes are never stored." };
  return { html: out.html, subject: out.subject };
}

export async function resendLoggedEmail(logId: number): Promise<{ ok: boolean; error?: string }> {
  const row = await getLogRow(logId);
  if (!row) return { ok: false, error: "Email not found." };
  const out = render(row);
  const recipients = row.recipients ?? [];
  if (!out || recipients.length === 0) return { ok: false, error: "This email can't be resent from here." };

  const budget = await getGmailBudget();
  if (recipients.length > budget.available) return { ok: false, error: "Today's Gmail sending limit is nearly used up." };

  const sent = await sendEmail({
    to: recipients,
    subject: out.subject,
    html: out.html,
    text: out.text,
    log: {
      kind: row.kind,
      storeId: row.store_id,
      reportDate: row.report_date,
      locale: (row.payload as { locale?: string; meta?: { locale?: string } }).locale ?? (row.payload as { meta?: { locale?: string } }).meta?.locale ?? null,
      trigger: "admin_resend",
      payload: row.payload,
    },
  });
  if (!sent.ok) return { ok: false, error: sent.error ?? "Sending failed." };

  // Settle the scheduled job's bookkeeping so it doesn't send the same thing again.
  const admin = createAdminClient();
  if (row.kind === SUMMARY_KIND && row.trigger === "cron" && row.store_id && row.report_date) {
    await admin
      .from("daily_summary_runs")
      .update({ status: "sent", error: null, email_log_id: sent.logId, finished_at: new Date().toISOString() })
      .eq("store_id", row.store_id)
      .eq("report_date", row.report_date);
  }
  if (row.kind === RENEWAL_KIND && row.store_id) {
    const p = row.payload as RenewalPayload;
    await admin
      .from("renewal_reminders")
      .upsert({ store_id: row.store_id, stage: p.stage, period_end: p.periodEnd, email_log_id: sent.logId }, { onConflict: "store_id,stage,period_end" });
  }
  return { ok: true };
}
