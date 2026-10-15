import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { PLAN_MONTHS, isPlanTerm } from "@/lib/plans";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { getBillingState, isBlocked } from "@/lib/billing-quote";
import { reconcileStoreOrders } from "@/lib/razorpay-reconcile";
import { getGmailBudget, getStoreRecipients } from "@/lib/daily-summary/service";
import { renderNudgeEmail, type NudgeLocale } from "./template";

export const ABANDONED_PAYMENT_KIND = "abandoned_payment";

const MIN_AGE_MS = 16 * 3_600_000; // "the next day": an evening attempt is nudged at the next 10:00 run
const MAX_AGE_MS = 72 * 3_600_000;
const STORE_COOLDOWN_MS = 7 * 86_400_000;
const SUPPORT_EMAIL = "support.rxsync@gmail.com";

export type NudgeRunResult = { candidates: number; sent: number; skipped: number; failed: number; notes: string[] };

type OrderRow = {
  id: number;
  razorpay_order_id: string;
  store_id: number;
  plan_term: string;
  created_at: string;
  locale: string | null;
};

/**
 * One gentle email to the owner of a store that opened checkout yesterday and never paid. Safe by design:
 * it asks Razorpay first (a customer who actually paid is activated, not nagged), skips stores that were
 * already nudged this week, are snoozed, suspended or have since paid, and claims the order in the
 * database before sending so the 10:00 and 13:00 runs can never both send it.
 */
export async function runAbandonedPaymentNudges(options: { deadline: number; now?: Date }): Promise<NudgeRunResult> {
  const admin = createAdminClient();
  const result: NudgeRunResult = { candidates: 0, sent: 0, skipped: 0, failed: 0, notes: [] };
  const now = (options.now ?? new Date()).getTime();

  const { data: settings } = await admin
    .from("email_platform_settings")
    .select("renewal_reminders_enabled")
    .eq("id", 1)
    .maybeSingle<{ renewal_reminders_enabled: boolean }>();
  if (settings && !settings.renewal_reminders_enabled) {
    result.notes.push("Reminder emails are switched off.");
    return result;
  }

  const { data: orders } = await admin
    .from("razorpay_orders")
    .select("id, razorpay_order_id, store_id, plan_term, created_at, locale")
    .eq("status", "created")
    .is("nudged_at", null)
    .not("store_id", "is", null)
    .lte("created_at", new Date(now - MIN_AGE_MS).toISOString())
    .gte("created_at", new Date(now - MAX_AGE_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<OrderRow[]>();

  // Newest attempt per store is the one we talk about.
  const byStore = new Map<number, OrderRow>();
  for (const o of orders ?? []) if (!byStore.has(o.store_id)) byStore.set(o.store_id, o);
  result.candidates = byStore.size;
  if (byStore.size === 0) return result;

  const storeIds = [...byStore.keys()];
  const [{ data: stores }, { data: prefs }, { data: recent }, { data: fresh }] = await Promise.all([
    admin.from("stores").select("id, name").in("id", storeIds).returns<{ id: number; name: string }[]>(),
    admin
      .from("store_email_settings")
      .select("store_id, language, reminders_snoozed_until")
      .in("store_id", storeIds)
      .returns<{ store_id: number; language: string; reminders_snoozed_until: string | null }[]>(),
    admin
      .from("razorpay_orders")
      .select("store_id")
      .in("store_id", storeIds)
      .gte("nudged_at", new Date(now - STORE_COOLDOWN_MS).toISOString())
      .returns<{ store_id: number }[]>(),
    admin
      .from("razorpay_orders")
      .select("store_id")
      .in("store_id", storeIds)
      .gt("created_at", new Date(now - MIN_AGE_MS).toISOString())
      .returns<{ store_id: number }[]>(),
  ]);
  const storeBy = new Map((stores ?? []).map((s) => [s.id, s]));
  const prefBy = new Map((prefs ?? []).map((p) => [p.store_id, p]));
  // Cooling down = nudged this week, or has a newer attempt (they are still deciding / just tried again).
  const coolingDown = new Set([...(recent ?? []), ...(fresh ?? [])].map((r) => r.store_id));
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  let available = (await getGmailBudget()).available;

  for (const [storeId, order] of byStore) {
    if (Date.now() > options.deadline) {
      result.notes.push("Stopped early (time limit); the next run picks up the rest.");
      break;
    }
    const store = storeBy.get(storeId);
    const pref = prefBy.get(storeId);
    if (!store || coolingDown.has(storeId) || (pref?.reminders_snoozed_until && pref.reminders_snoozed_until >= today)) {
      result.skipped++;
      continue;
    }

    // Did they actually pay? Ask Razorpay; if so this activates the plan and there is nothing to nudge.
    const finished = await reconcileStoreOrders(storeId, { lookbackMs: MAX_AGE_MS + 3_600_000, recheckMs: 0, max: 5 });
    if (finished.length > 0) {
      result.skipped++;
      continue;
    }

    const state = await getBillingState(storeId);
    const term = isPlanTerm(order.plan_term) ? order.plan_term : "12m";
    const quote = state?.quotes[term];
    if (!state || state.locked || !quote || isBlocked(quote)) {
      result.skipped++;
      continue;
    }
    // Already paid up with plenty of time left and this was only an early renewal attempt: say nothing.
    if (quote.kind === "renew" && (state.daysLeft ?? 0) > 30) {
      result.skipped++;
      continue;
    }

    // Claim every open order of this store in the window, then send: a failure releases the claim.
    const { data: claimed } = await admin
      .from("razorpay_orders")
      .update({ nudged_at: new Date().toISOString() })
      .eq("store_id", storeId)
      .eq("status", "created")
      .is("nudged_at", null)
      .gte("created_at", new Date(now - MAX_AGE_MS).toISOString())
      .select("id");
    if (!claimed || claimed.length === 0) {
      result.skipped++;
      continue;
    }
    const release = () =>
      admin
        .from("razorpay_orders")
        .update({ nudged_at: null })
        .in(
          "id",
          claimed.map((c) => c.id),
        );

    const recipients = (await getStoreRecipients(storeId)).filter((e) => !e.endsWith("@example.com"));
    if (recipients.length === 0) {
      await release();
      result.skipped++;
      continue;
    }
    if (recipients.length > available) {
      await release();
      result.failed++;
      result.notes.push("Gmail budget reached; remaining nudges retry at the next run.");
      break;
    }

    const locale = (["hi", "mr"].includes(order.locale ?? "") ? order.locale : ["hi", "mr"].includes(pref?.language ?? "") ? pref?.language : "en") as NudgeLocale;
    const { subject, html, text } = renderNudgeEmail({
      payload: { storeName: store.name, term, months: PLAN_MONTHS[term], amount: quote.amountPaise / 100, locale },
      url: `${getAppBaseUrl()}/dashboard/settings?tab=subscription`,
      supportEmail: SUPPORT_EMAIL,
      whatsapp: SUPPORT_WHATSAPP_NUMBER,
    });
    const sent = await sendEmail({
      to: recipients,
      subject,
      html,
      text,
      log: { kind: ABANDONED_PAYMENT_KIND, storeId, locale, trigger: "cron" },
    });
    if (sent.ok) {
      available -= recipients.length;
      result.sent++;
    } else {
      await release();
      result.failed++;
    }
  }
  return result;
}
