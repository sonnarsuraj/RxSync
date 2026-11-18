import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { computeStoreHealth, nudgeMessage } from "@/lib/admin-health";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { PAYMENT_GRACE_DAYS } from "@/lib/auth/account-access";
import { addDays, daysBetween, istDate } from "@/lib/renewals/stages";
import { renderAdminDigest, type DigestPayload, type DigestStore } from "./template";

export const DIGEST_KIND = "admin_digest";

type Store = {
  id: number;
  name: string;
  phone: string | null;
  plan: string;
  subscription_status: string;
  is_active: boolean;
  closed_at: string | null;
  trial_ends_at: string | null;
  paid_until: string | null;
  created_at: string;
};
type Activity = {
  store_id: number;
  last_sale_at: string | null;
  sales_7d: number;
  sales_prev_7d: number;
  sales_total: number;
  medicines_count: number;
  stocked_medicines: number;
  customers_count: number;
  open_tickets: number;
};

const istStart = (date: string) => new Date(`${date}T00:00:00+05:30`).toISOString();
const shortDate = (date: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${date}T12:00:00Z`));

function wa(phone: string | null, message: string) {
  return phone && isPlausiblePhone(phone) ? buildWhatsAppShareUrl(phone, message) : null;
}

export async function buildDigestPayload(now = new Date()): Promise<DigestPayload> {
  const admin = createAdminClient();
  const today = istDate(now);
  const yesterday = addDays(today, -1);
  const dayBefore = addDays(today, -2);

  const [storesRes, activityRes, ownersRes, usersRes, ySalesRes, pSalesRes, feedbackRes, failedRes, runsRes, remindersRes, newErrorsRes, openErrorsRes] = await Promise.all([
    admin
      .from("stores")
      .select("id, name, phone, plan, subscription_status, is_active, closed_at, trial_ends_at, paid_until, created_at")
      .returns<Store[]>(),
    admin.rpc("ops_store_activity"),
    admin.from("profiles").select("id, store_id").eq("role", "owner").returns<{ id: string; store_id: number | null }[]>(),
    admin.auth.admin.listUsers({ perPage: 1000 }),
    admin.rpc("ops_sales_by_store", { p_from: istStart(yesterday), p_to: istStart(today) }),
    admin.rpc("ops_sales_by_store", { p_from: istStart(dayBefore), p_to: istStart(yesterday) }),
    admin
      .from("feedback")
      .select("id", { count: "exact", head: true })
      .neq("status", "resolved")
      .lt("created_at", new Date(now.getTime() - 86_400_000).toISOString()),
    admin
      .from("email_send_log")
      .select("id", { count: "exact", head: true })
      .eq("ok", false)
      .gte("created_at", istStart(yesterday))
      .lt("created_at", istStart(today)),
    admin.from("daily_summary_runs").select("status").eq("report_date", yesterday).returns<{ status: string }[]>(),
    admin
      .from("renewal_reminders")
      .select("id", { count: "exact", head: true })
      .gte("sent_at", istStart(yesterday))
      .lt("sent_at", istStart(today)),
    admin
      .from("error_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", istStart(yesterday))
      .lt("created_at", istStart(today)),
    admin.from("error_logs").select("id", { count: "exact", head: true }).is("resolved_at", null),
  ]);

  const users = new Map((usersRes.data?.users ?? []).map((u) => [u.id, u]));
  const ownerEmails = new Map<number, string[]>();
  const ownerLogin = new Map<number, string | null>();
  for (const o of ownersRes.data ?? []) {
    if (!o.store_id) continue;
    const u = users.get(o.id);
    ownerEmails.set(o.store_id, [...(ownerEmails.get(o.store_id) ?? []), (u?.email ?? "").toLowerCase()]);
    const prev = ownerLogin.get(o.store_id) ?? null;
    const last = u?.last_sign_in_at ?? null;
    ownerLogin.set(o.store_id, !prev || (last && last > prev) ? last : prev);
  }
  // Same rule as private.is_test_store: every login on @example.com.
  const isTest = (id: number) => {
    const emails = ownerEmails.get(id) ?? [];
    return emails.length > 0 && emails.every((e) => e.endsWith("@example.com"));
  };

  const activity = new Map(((activityRes.data ?? []) as Activity[]).map((a) => [Number(a.store_id), a]));
  const stores = (storesRes.data ?? []).filter((s) => !isTest(s.id) && !s.closed_at && s.is_active);
  const open = stores.filter((s) => s.subscription_status === "trial" || s.subscription_status === "active");
  const nowMs = now.getTime();

  // Stores that can actually bill today: not an expired trial, not a Pro store
  // past its grace period (same rule as getAccountAccessBlock).
  const lockedOut = (s: Store) =>
    s.subscription_status === "active" && s.plan === "pro" && !!s.paid_until && daysBetween(today, s.paid_until.slice(0, 10)) < -PAYMENT_GRACE_DAYS;
  const trialOver = (s: Store) => s.subscription_status === "trial" && !!s.trial_ends_at && Date.parse(s.trial_ends_at) <= now.getTime();
  const canBill = open.filter((s) => !lockedOut(s) && !trialOver(s));

  const quiet: DigestStore[] = [];
  const renewals: DigestStore[] = [];
  const trialsEnding: DigestStore[] = [];
  const trialsEnded: DigestStore[] = [];
  const signups: DigestStore[] = [];
  const stuckSetup: DigestStore[] = [];

  for (const s of open) {
    const a = activity.get(s.id);
    const sales7 = Number(a?.sales_7d ?? 0);
    const salesPrev7 = Number(a?.sales_prev_7d ?? 0);
    const salesTotal = Number(a?.sales_total ?? 0);
    const health = computeStoreHealth(
      {
        createdAt: s.created_at,
        subscriptionStatus: s.subscription_status,
        trialEndsAt: s.trial_ends_at,
        lastSaleAt: a?.last_sale_at ?? null,
        sales7d: sales7,
        salesPrev7d: salesPrev7,
        salesTotal,
        medicinesCount: Number(a?.medicines_count ?? 0),
        stockedMedicines: Number(a?.stocked_medicines ?? 0),
        customersCount: Number(a?.customers_count ?? 0),
        openTickets: Number(a?.open_tickets ?? 0),
        lastLoginAt: ownerLogin.get(s.id) ?? null,
      },
      nowMs,
    );
    const setupDone = health.setupSteps.filter((x) => x.done).length;
    const ageDays = Math.floor((nowMs - Date.parse(s.created_at)) / 86_400_000);
    const trialEnded = trialOver(s);

    // Churn risk: a store that *was* billing has stopped or dropped sharply.
    // A locked-out or expired store can't bill; it's listed under renewals/trials instead.
    if (!trialEnded && !lockedOut(s) && salesTotal > 0 && a?.last_sale_at) {
      const idle = Math.floor((nowMs - Date.parse(a.last_sale_at)) / 86_400_000);
      if (idle >= 3 && idle <= 30) {
        quiet.push({
          id: s.id,
          name: s.name,
          detail: `No sale in ${idle} days${salesPrev7 > 0 ? ` · ${salesPrev7} bills the week before` : ""} · health ${health.score}`,
          whatsappUrl: wa(s.phone, nudgeMessage(s.name, health)),
        });
      } else if (idle < 3 && salesPrev7 >= 10 && sales7 <= salesPrev7 * 0.5) {
        const drop = Math.round((1 - sales7 / salesPrev7) * 100);
        quiet.push({
          id: s.id,
          name: s.name,
          detail: `Sales down ${drop}% this week (${sales7} vs ${salesPrev7} bills) · health ${health.score}`,
          whatsappUrl: wa(s.phone, nudgeMessage(s.name, health)),
        });
      }
    }

    // Renewals (same day maths as the reminder emails)
    if (s.subscription_status === "active" && s.plan === "pro" && s.paid_until) {
      const d = daysBetween(today, s.paid_until.slice(0, 10));
      const lock = addDays(s.paid_until.slice(0, 10), PAYMENT_GRACE_DAYS);
      let detail: string | null = null;
      if (d >= 0 && d <= 7) detail = d === 0 ? `Due today (${shortDate(s.paid_until)})` : `Due in ${d} days (${shortDate(s.paid_until)})`;
      else if (d < 0 && d >= -PAYMENT_GRACE_DAYS) detail = `${-d} days overdue · billing stops after ${shortDate(lock)}`;
      else if (d < -PAYMENT_GRACE_DAYS && d >= -30) detail = `Locked out since ${shortDate(addDays(lock, 1))} · ${-d} days overdue`;
      if (detail) {
        renewals.push({
          id: s.id,
          name: s.name,
          detail,
          whatsappUrl: wa(s.phone, `Namaste! This is the RxSync team. A quick reminder that the RxSync plan for ${s.name} ${d >= 0 ? `is due on ${shortDate(s.paid_until)}` : "payment is pending"}. Shall we share the payment details?`),
        });
      }
    }

    // Trials
    if (s.subscription_status === "trial" && s.trial_ends_at) {
      const d = daysBetween(today, istDate(s.trial_ends_at));
      if (d >= 0 && d <= 3 && !trialEnded) {
        trialsEnding.push({
          id: s.id,
          name: s.name,
          detail: `${d === 0 ? "Ends today" : `Ends in ${d} days`} · ${salesTotal} bills so far · setup ${setupDone}/4`,
          whatsappUrl: wa(s.phone, `Namaste! This is the RxSync team. ${s.name}'s free trial ends ${d === 0 ? "today" : `in ${d} days`}. Can we help you move to Pro so billing doesn't stop?`),
        });
      } else if (d <= 0 && d >= -7) {
        trialsEnded.push({
          id: s.id,
          name: s.name,
          detail: `${d === 0 ? "Ended today" : `Ended ${-d} days ago`} · ${salesTotal} bills during the trial`,
          whatsappUrl: wa(s.phone, `Namaste! This is the RxSync team. ${s.name}'s free trial ended recently. Would you like to continue on Pro? Your data is safe and ready.`),
        });
      }
    }

    // Onboarding
    const created = istDate(s.created_at);
    if (created === yesterday) {
      signups.push({ id: s.id, name: s.name, detail: `Joined yesterday · setup ${setupDone}/4${s.phone ? ` · ${s.phone}` : ""}`, whatsappUrl: wa(s.phone, nudgeMessage(s.name, health)) });
    } else if (ageDays >= 3 && ageDays <= 14 && setupDone < 4 && !trialEnded) {
      const missing = health.setupSteps.find((x) => !x.done);
      stuckSetup.push({
        id: s.id,
        name: s.name,
        detail: `Joined ${ageDays} days ago · next step: ${missing?.label.toLowerCase() ?? "first sale"} · setup ${setupDone}/4`,
        whatsappUrl: wa(s.phone, nudgeMessage(s.name, health)),
      });
    }
  }

  const ySales = (ySalesRes.data ?? []) as { store_id: number; bills: number; total: number }[];
  const pSales = (pSalesRes.data ?? []) as { store_id: number; bills: number; total: number }[];
  const nameOf = new Map((storesRes.data ?? []).map((s) => [s.id, s.name]));
  const realY = ySales.filter((r) => !isTest(Number(r.store_id)));
  const runs = { sent: 0, skipped: 0, failed: 0 };
  for (const r of runsRes.data ?? []) {
    if (r.status === "sent") runs.sent++;
    else if (r.status === "skipped_no_sales") runs.skipped++;
    else if (r.status === "failed") runs.failed++;
  }

  return {
    date: today,
    yesterday: {
      date: yesterday,
      billedStores: realY.length,
      activeStores: canBill.length,
      bills: realY.reduce((n, r) => n + Number(r.bills), 0),
      total: realY.reduce((n, r) => n + Number(r.total), 0),
      prevTotal: pSales.filter((r) => !isTest(Number(r.store_id))).reduce((n, r) => n + Number(r.total), 0),
      top: [...realY]
        .sort((a, b) => Number(b.total) - Number(a.total))
        .slice(0, 3)
        .map((r) => ({ name: nameOf.get(Number(r.store_id)) ?? `Store #${r.store_id}`, total: Number(r.total), bills: Number(r.bills) })),
    },
    quiet,
    trialsEnding,
    trialsEnded,
    renewals,
    signups,
    stuckSetup,
    ops: {
      overdueFeedback: feedbackRes.count ?? 0,
      failedEmails: failedRes.count ?? 0,
      summaries: runs,
      reminders: remindersRes.count ?? 0,
      newErrors: newErrorsRes.count ?? 0,
      openErrors: openErrorsRes.count ?? 0,
    },
  };
}

async function adminEmails() {
  const admin = createAdminClient();
  const { data } = await admin.from("profiles").select("id").eq("role", "platform_admin").returns<{ id: string }[]>();
  const emails: string[] = [];
  for (const p of data ?? []) {
    const { data: u } = await admin.auth.admin.getUserById(p.id);
    if (u.user?.email) emails.push(u.user.email);
  }
  return emails;
}

export function renderDigest(payload: DigestPayload) {
  return renderAdminDigest(payload, getAppBaseUrl());
}

/**
 * Scheduled: once per day (admin_digest_runs is the claim). Manual ("send to
 * me now" from /admin/emails): pass `to`, skips the claim and the switch.
 */
export async function runAdminDigest(options: { to?: string[]; trigger: "cron" | "admin_test" }): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  const admin = createAdminClient();
  const today = istDate();
  const scheduled = options.trigger === "cron";

  if (scheduled) {
    const { data: settings } = await admin
      .from("email_platform_settings")
      .select("admin_digest_enabled")
      .eq("id", 1)
      .maybeSingle<{ admin_digest_enabled: boolean }>();
    if (settings && !settings.admin_digest_enabled) return { ok: true, skipped: "Admin digest is switched off." };
    const { error } = await admin.from("admin_digest_runs").insert({ digest_date: today });
    if (error) return { ok: true, skipped: "Already sent today." };
  }

  const release = () => (scheduled ? admin.from("admin_digest_runs").delete().eq("digest_date", today) : Promise.resolve());
  try {
    const to = options.to?.length ? options.to : await adminEmails();
    if (to.length === 0) {
      await release();
      return { ok: false, error: "No platform admin email address found." };
    }
    const payload = await buildDigestPayload();
    const { subject, html, text } = renderDigest(payload);
    const sent = await sendEmail({
      to,
      subject,
      html,
      text,
      log: { kind: DIGEST_KIND, storeId: null, reportDate: today, locale: "en", trigger: options.trigger, payload },
    });
    if (!sent.ok) {
      await release();
      return { ok: false, error: sent.error };
    }
    if (scheduled) await admin.from("admin_digest_runs").update({ email_log_id: sent.logId }).eq("digest_date", today);
    return { ok: true };
  } catch (error) {
    await release();
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

