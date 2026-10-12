import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { MRR_PER_PRO, isPlanTerm } from "@/lib/plans";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { getGmailBudget, getStoreRecipients } from "@/lib/daily-summary/service";
import { istDate, renewalStageFor, type RenewalStoreInput } from "./stages";
import { renderRenewalEmail, renewalWhatsAppMessage, type ReminderLocale, type RenewalPayload } from "./template";

export const RENEWAL_KIND = "renewal_reminder";
const LIST_PRICE = MRR_PER_PRO; // per-month fallback only; packages are quoted at their real price (see template.ts)

type StoreRow = RenewalStoreInput & { id: number; name: string; plan_term?: string | null };

export function renderRenewal(payload: RenewalPayload) {
  return renderRenewalEmail({
    payload,
    whatsappUrl: buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, renewalWhatsAppMessage(payload.locale, payload.storeName)),
    billingUrl: `${getAppBaseUrl()}/dashboard/settings?tab=subscription`,
  });
}

async function lastPaymentAmounts(storeIds: number[]) {
  const amounts = new Map<number, number>();
  if (storeIds.length === 0) return amounts;
  const { data } = await createAdminClient()
    .from("subscription_payments")
    .select("store_id, amount, period_start, period_end, paid_on")
    .in("store_id", storeIds)
    .is("voided_at", null)
    .order("paid_on", { ascending: false })
    .returns<{ store_id: number; amount: number; period_start: string; period_end: string; paid_on: string }[]>();
  for (const p of data ?? []) {
    if (amounts.has(p.store_id)) continue;
    // Normalise multi-month payments to a monthly figure (~30.4 days/month).
    const days = Math.max(1, (Date.parse(p.period_end) - Date.parse(p.period_start)) / 86_400_000 + 1);
    const months = Math.max(1, Math.round(days / 30.4));
    amounts.set(p.store_id, Math.round(Number(p.amount) / months));
  }
  return amounts;
}

export type RenewalRunResult = { checked: number; due: number; sent: number; failed: number; skipped: number; notes: string[] };

export async function runRenewalReminders(options: { deadline: number; now?: Date }): Promise<RenewalRunResult> {
  const admin = createAdminClient();
  const result: RenewalRunResult = { checked: 0, due: 0, sent: 0, failed: 0, skipped: 0, notes: [] };

  const { data: settings } = await admin
    .from("email_platform_settings")
    .select("renewal_reminders_enabled")
    .eq("id", 1)
    .maybeSingle<{ renewal_reminders_enabled: boolean }>();
  if (settings && !settings.renewal_reminders_enabled) {
    result.notes.push("Renewal reminders are switched off.");
    return result;
  }

  const nowDate = options.now ?? new Date();
  const today = istDate(nowDate);
  const [{ data: stores }, { data: prefs }] = await Promise.all([
    admin
      .from("stores")
      .select("id, name, plan, plan_term, subscription_status, is_active, closed_at, trial_ends_at, paid_until")
      .in("subscription_status", ["trial", "active"])
      .returns<StoreRow[]>(),
    admin
      .from("store_email_settings")
      .select("store_id, language, reminders_snoozed_until")
      .returns<{ store_id: number; language: string; reminders_snoozed_until: string | null }[]>(),
  ]);
  const prefBy = new Map((prefs ?? []).map((p) => [p.store_id, p]));

  const due = (stores ?? [])
    .map((s) => ({ store: s, due: renewalStageFor(s, today, nowDate.getTime()) }))
    .filter((x): x is { store: StoreRow; due: NonNullable<ReturnType<typeof renewalStageFor>> } => x.due !== null);
  result.checked = stores?.length ?? 0;
  result.due = due.length;
  if (due.length === 0) return result;

  const amounts = await lastPaymentAmounts(due.map((d) => d.store.id));
  let available = (await getGmailBudget()).available;

  for (const { store, due: d } of due) {
    if (Date.now() > options.deadline) {
      result.notes.push("Stopped early (time limit); the 13:00 run picks up the rest.");
      break;
    }
    const pref = prefBy.get(store.id);
    if (pref?.reminders_snoozed_until && pref.reminders_snoozed_until >= today) {
      result.skipped++;
      continue;
    }

    // Claim first: the unique (store, stage, period_end) key makes a second
    // run (13:00 retry, or a manual "run now") a no-op for this stage.
    const { data: claim, error: claimError } = await admin
      .from("renewal_reminders")
      .insert({ store_id: store.id, stage: d.stage, period_end: d.periodEnd })
      .select("id")
      .single<{ id: number }>();
    if (claimError || !claim) continue; // already sent (23505) or transient: next run retries

    const release = () => admin.from("renewal_reminders").delete().eq("id", claim.id);

    const recipients = (await getStoreRecipients(store.id)).filter((e) => !e.endsWith("@example.com"));
    if (recipients.length === 0) {
      await release();
      result.skipped++;
      continue;
    }
    if (recipients.length > available) {
      await release();
      result.failed++;
      result.notes.push("Gmail budget reached; remaining reminders retry at the next run.");
      break;
    }

    const payload: RenewalPayload = {
      stage: d.stage,
      storeName: store.name,
      periodEnd: d.periodEnd,
      daysLeft: d.daysLeft,
      lockDate: d.lockDate,
      amount: amounts.get(store.id) ?? LIST_PRICE,
      planTerm: isPlanTerm(store.plan_term) ? store.plan_term : null,
      locale: (pref?.language === "hi" || pref?.language === "mr" ? pref.language : "en") as ReminderLocale,
    };
    const { subject, html, text } = renderRenewal(payload);
    const sent = await sendEmail({
      to: recipients,
      subject,
      html,
      text,
      log: { kind: RENEWAL_KIND, storeId: store.id, reportDate: today, locale: payload.locale, trigger: "cron", payload },
    });
    if (sent.ok) {
      available -= recipients.length;
      await admin.from("renewal_reminders").update({ email_log_id: sent.logId }).eq("id", claim.id);
      result.sent++;
    } else {
      await release(); // free the stage so the next run retries it
      result.failed++;
    }
  }
  return result;
}
