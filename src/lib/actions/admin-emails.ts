"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getAppBaseUrl } from "@/lib/app-url";
import { runDueDailySummaries, sendSummaryNow } from "@/lib/daily-summary/service";
import { renderLoggedEmail, resendLoggedEmail } from "@/lib/email-log";
import { runRenewalReminders } from "@/lib/renewals/service";
import { runAdminDigest } from "@/lib/admin-digest/service";

// Admin Email Management (/admin/emails). Writes go through SECURITY DEFINER
// RPCs that re-check platform-admin and audit-log; the check here fails fast.

type Result = { error?: string; message?: string };

async function requireAdmin() {
  const profile = await getCurrentProfile(true);
  return profile?.role === "platform_admin" ? profile : null;
}

function revalidate() {
  revalidatePath("/admin/emails");
}

export async function setDailySummaryMasterSwitch(enabled: boolean): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_daily_summary_enabled", { p_enabled: enabled });
  if (error) return { error: "Could not update the switch." };
  revalidate();
  return {};
}

const scheduleSchema = z.object({
  storeId: z.number().int().positive(),
  sendTime: z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/),
  paused: z.boolean(),
  note: z.string().trim().max(200).optional(),
});

export async function updateStoreEmailSchedule(input: z.infer<typeof scheduleSchema>): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { error: "Pick a time on a 15-minute step." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_store_email_settings", {
    p_store_id: parsed.data.storeId,
    p_send_time: `${parsed.data.sendTime}:00`,
    p_admin_paused: parsed.data.paused,
    p_admin_note: parsed.data.note ?? null,
  });
  if (error) return { error: "Could not save the schedule." };
  revalidate();
  return {};
}

// Writes the app URL + CRON_SECRET (both read from this server's env, never
// from the browser) into Supabase Vault for the pg_cron dispatcher.
export async function connectEmailScheduler(): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return { error: "CRON_SECRET is not set (or shorter than 16 characters) in this deployment's environment." };
  }
  const url = getAppBaseUrl();
  if (url.startsWith("http://localhost")) {
    return { error: "Connect the scheduler from the live site, not localhost. pg_cron cannot reach your computer." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_configure_email_scheduler", { p_app_url: url, p_secret: secret });
  if (error) return { error: "Could not save the scheduler settings." };
  revalidate();
  return { message: `Scheduler connected to ${url}` };
}

export async function runDueSummariesNow(): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  try {
    const r = await runDueDailySummaries({ deadline: Date.now() + 40_000 });
    revalidate();
    return {
      message:
        r.due === 0
          ? "Nothing is due right now."
          : `Due ${r.due}: sent ${r.sent}, skipped (no sales) ${r.skipped}, failed ${r.failed}${r.deferred ? `, deferred ${r.deferred}` : ""}.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Run failed." };
  }
}

const sendSchema = z.object({
  storeId: z.number().int().positive(),
  day: z.enum(["today", "yesterday"]),
  toMe: z.boolean(),
});

export async function sendStoreSummary(input: z.infer<typeof sendSchema>): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid request." };

  let to: string[] | undefined;
  if (parsed.data.toMe) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) return { error: "Your admin account has no email address." };
    to = [user.email];
  }
  try {
    const r = await sendSummaryNow({
      storeId: parsed.data.storeId,
      day: parsed.data.day,
      trigger: parsed.data.toMe ? "admin_test" : "admin_send",
      to,
    });
    revalidate();
    if (!r.ok) return { error: r.error };
    return { message: `Sent (${r.salesCount ?? 0} ${r.salesCount === 1 ? "bill" : "bills"} in the report).` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Sending failed." };
  }
}

export async function previewEmail(logId: number): Promise<{ html?: string; subject?: string; error?: string }> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  return renderLoggedEmail(logId);
}

export async function resendEmail(logId: number): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const r = await resendLoggedEmail(logId);
  revalidate();
  return r.ok ? { message: "Resent." } : { error: r.error };
}

// Convenience for first-time setup: a strong value to paste into Vercel as CRON_SECRET.
export async function generateCronSecret(): Promise<{ secret?: string; error?: string }> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  return { secret: randomBytes(24).toString("base64url") };
}

export async function setEmailAutomation(input: { renewals: boolean; digest: boolean }): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_email_automation", { p_renewals: input.renewals, p_digest: input.digest });
  if (error) return { error: "Could not update the setting." };
  revalidate();
  return {};
}

export async function runRenewalRemindersNow(): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  try {
    const r = await runRenewalReminders({ deadline: Date.now() + 40_000 });
    revalidate();
    if (r.notes.length && r.due === 0) return { message: r.notes.join(" ") };
    return {
      message: r.due === 0 ? "No store needs a reminder today." : `Due ${r.due}: sent ${r.sent}, skipped ${r.skipped}, failed ${r.failed} (already-sent stages are never repeated).`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Run failed." };
  }
}

export async function sendDigestToMe(): Promise<Result> {
  const profile = await requireAdmin();
  if (!profile) return { error: "Unauthorized" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Your admin account has no email address." };
  const r = await runAdminDigest({ to: [user.email], trigger: "admin_test" });
  revalidate();
  return r.ok ? { message: `Today's brief sent to ${user.email}.` } : { error: r.error ?? "Sending failed." };
}

const snoozeSchema = z.object({
  storeId: z.number().int().positive(),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function snoozeRenewalReminders(input: z.infer<typeof snoozeSchema>): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = snoozeSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid date." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_snooze_reminders", { p_store_id: parsed.data.storeId, p_until: parsed.data.until });
  if (error) return { error: "Snooze must end within the next 60 days." };
  revalidatePath(`/admin/stores/${parsed.data.storeId}`);
  return {};
}
