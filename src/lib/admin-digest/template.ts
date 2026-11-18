// Admin daily brief: pure renderer (preview/resend re-render from payload).
// English only — it goes to the RxSync team, not to stores.

import { BODY, C, HEAD, ctaButton, emailShell, esc, formatRupees } from "@/lib/email-ui";

export type DigestStore = {
  id: number;
  name: string;
  detail: string; // the reason / numbers, one line
  whatsappUrl?: string | null;
};

export type DigestPayload = {
  date: string; // YYYY-MM-DD, the brief's day (IST)
  yesterday: {
    date: string;
    billedStores: number;
    activeStores: number;
    bills: number;
    total: number;
    prevTotal: number; // the day before, for the trend
    top: { name: string; total: number; bills: number }[];
  };
  quiet: DigestStore[]; // churn risk
  trialsEnding: DigestStore[];
  trialsEnded: DigestStore[];
  renewals: DigestStore[];
  signups: DigestStore[];
  stuckSetup: DigestStore[];
  ops: {
    overdueFeedback: number;
    failedEmails: number;
    summaries: { sent: number; skipped: number; failed: number };
    reminders: number;
    /** App errors first seen yesterday / still open. Optional: briefs saved before 2026-11-18 lack them. */
    newErrors?: number;
    openErrors?: number;
  };
};

function storeList(title: string, emoji: string, rows: DigestStore[], baseUrl: string, tone: "red" | "amber" | "sage") {
  if (rows.length === 0) return "";
  const color = tone === "red" ? C.red : tone === "amber" ? C.amber : C.sage;
  const items = rows
    .slice(0, 12)
    .map(
      (r) => `<tr>
        <td class="rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border}">
          <a href="${esc(`${baseUrl}/admin/stores/${r.id}`)}" class="rx-ink" style="font:700 14px/1.4 ${BODY};color:${C.ink};text-decoration:none">${esc(r.name)}</a>
          <div class="rx-muted" style="font:13px/1.45 ${BODY};color:${C.muted}">${esc(r.detail)}</div>
        </td>
        <td align="right" valign="middle" class="rx-row" style="padding:10px 0 10px 8px;border-bottom:1px dashed ${C.border};white-space:nowrap">
          ${r.whatsappUrl && /^https:\/\//.test(r.whatsappUrl) ? `<a href="${esc(r.whatsappUrl)}" style="font:700 12px/1 ${BODY};color:${C.sage};text-decoration:none;border:1px solid ${C.sage};border-radius:999px;padding:6px 10px">WhatsApp</a>` : ""}
        </td>
      </tr>`,
    )
    .join("");
  const more = rows.length > 12 ? `<p class="rx-muted" style="margin:6px 0 0;font:12px/1.4 ${BODY};color:${C.muted}">+ ${rows.length - 12} more</p>` : "";
  return `<tr><td class="rx-pad" style="padding:22px 28px 0">
    <p style="margin:0 0 4px;font:800 16px/1.3 ${HEAD};color:${color}">${emoji} ${esc(title)} <span style="font:700 12px/1 ${BODY};background:${color};color:${C.onSage};border-radius:999px;padding:3px 8px;vertical-align:middle">${rows.length}</span></p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${items}</table>${more}
  </td></tr>`;
}

export function digestActionCount(p: DigestPayload) {
  return p.quiet.length + p.trialsEnding.length + p.trialsEnded.length + p.renewals.length + p.stuckSetup.length;
}

export function renderAdminDigest(payload: DigestPayload, baseUrl: string): { subject: string; html: string; text: string } {
  const p = payload;
  const y = p.yesterday;
  const actions = digestActionCount(p);
  const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(
    new Date(`${p.date}T12:00:00Z`),
  );
  const trend = y.prevTotal > 0 ? Math.round(((y.total - y.prevTotal) / y.prevTotal) * 100) : null;

  const subject = `RxSync daily brief · ${actions === 0 ? "all clear" : `${actions} to act on`} · ${formatRupees(y.total)} billed yesterday`;

  const tile = (label: string, value: string, sub: string) => `<td width="33%" valign="top" style="padding:5px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="rx-soft" style="background:${C.sand};border:1px solid ${C.border};border-radius:12px"><tr><td style="padding:12px 14px">
      <p class="rx-muted" style="margin:0 0 4px;font:600 11px/1.3 ${BODY};color:${C.muted}">${esc(label)}</p>
      <p class="rx-ink" style="margin:0;font:800 19px/1.2 ${HEAD};color:${C.ink}">${esc(value)}</p>
      <p class="rx-muted" style="margin:3px 0 0;font:11px/1.3 ${BODY};color:${C.muted}">${esc(sub)}</p>
    </td></tr></table>
  </td>`;

  const hero = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background:${C.sageDark};border-radius:16px">
    <tr><td style="padding:16px 20px">
      <p style="margin:0;font:700 11px/1.3 ${BODY};letter-spacing:1.4px;text-transform:uppercase;color:${C.onSage};opacity:.8">To act on today</p>
      <p style="margin:4px 0 0;font:800 38px/1.05 ${HEAD};color:${C.onSage}">${actions === 0 ? "All clear ✓" : actions}</p>
    </td></tr>
  </table>`;

  const topRows = y.top
    .map(
      (s, i) => `<tr>
        <td class="rx-ink rx-row" style="padding:8px 0;border-bottom:1px dashed ${C.border};font:14px/1.4 ${BODY};color:${C.ink}">${i + 1}. ${esc(s.name)}</td>
        <td align="right" class="rx-muted rx-row" style="padding:8px 0;border-bottom:1px dashed ${C.border};font:13px/1.4 ${BODY};color:${C.muted}">${s.bills} bills</td>
        <td align="right" class="rx-ink rx-row" style="padding:8px 0 8px 12px;border-bottom:1px dashed ${C.border};font:700 14px/1.4 ${BODY};color:${C.ink}">${formatRupees(s.total)}</td>
      </tr>`,
    )
    .join("");

  const opsLine = [
    p.ops.overdueFeedback ? `${p.ops.overdueFeedback} feedback unanswered >24h` : null,
    p.ops.failedEmails ? `${p.ops.failedEmails} emails failed yesterday` : null,
    `Daily reports yesterday: ${p.ops.summaries.sent} sent · ${p.ops.summaries.skipped} no-sale · ${p.ops.summaries.failed} failed`,
    `${p.ops.reminders} renewal ${p.ops.reminders === 1 ? "reminder" : "reminders"} sent yesterday`,
    p.ops.newErrors || p.ops.openErrors
      ? `App errors: ${p.ops.newErrors ?? 0} new yesterday · ${p.ops.openErrors ?? 0} open (Admin → Errors)`
      : null,
  ].filter(Boolean) as string[];

  const body = `
    <tr><td class="rx-pad" style="padding:20px 23px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${tile("Billed yesterday", formatRupees(y.total), trend === null ? "—" : `${trend >= 0 ? "▲" : "▼"} ${Math.abs(trend)}% vs day before`)}
        ${tile("Bills", y.bills.toLocaleString("en-IN"), `${y.billedStores} of ${y.activeStores} stores billed`)}
        ${tile("New signups", String(p.signups.length), `${p.stuckSetup.length} stuck in setup`)}
      </tr></table>
    </td></tr>
    ${storeList("Going quiet: churn risk", "🚨", p.quiet, baseUrl, "red")}
    ${storeList("Renewals: collect payment", "💰", p.renewals, baseUrl, "amber")}
    ${storeList("Trials ending in 3 days", "⏳", p.trialsEnding, baseUrl, "amber")}
    ${storeList("Trials ended, not converted", "🔚", p.trialsEnded, baseUrl, "red")}
    ${storeList("Stuck in setup", "🧩", p.stuckSetup, baseUrl, "amber")}
    ${storeList("New signups yesterday", "🌱", p.signups, baseUrl, "sage")}
    ${
      topRows
        ? `<tr><td class="rx-pad" style="padding:22px 28px 0">
      <p style="margin:0 0 4px;font:800 16px/1.3 ${HEAD};color:${C.sage}">🏆 Top stores yesterday</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${topRows}</table>
    </td></tr>`
        : ""
    }
    <tr><td class="rx-pad" style="padding:22px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="rx-soft" style="background:${C.sand};border-radius:12px"><tr><td style="padding:12px 16px">
        <p class="rx-muted" style="margin:0 0 4px;font:700 11px/1.3 ${BODY};letter-spacing:1.2px;text-transform:uppercase;color:${C.muted}">🛠 Operations</p>
        ${opsLine.map((l) => `<p class="rx-ink" style="margin:2px 0;font:13px/1.5 ${BODY};color:${C.ink}">${esc(l)}</p>`).join("")}
      </td></tr></table>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:22px 28px 8px">
      ${ctaButton(`${baseUrl}/admin/health`, "Open Store Health")}
      ${ctaButton(`${baseUrl}/admin/payments`, "Payments", "outline")}
      ${p.ops.newErrors ? ctaButton(`${baseUrl}/admin/errors`, "Errors", "outline") : ""}
    </td></tr>`;

  const html = emailShell({
    lang: "en",
    title: subject,
    preheader: actions === 0 ? "Nothing needs you today." : `${actions} stores need attention today.`,
    label: "Admin daily brief",
    heading: "Your daily brief ☀️",
    subheading: dateLabel,
    hero,
    body,
    footer: `Sent to RxSync platform admins. Turn this off in Admin → Emails.`,
  });

  const section = (title: string, rows: DigestStore[]) => (rows.length ? [`${title} (${rows.length}):`, ...rows.map((r) => `  - ${r.name}: ${r.detail}`), ""] : []);
  const text = [
    `RxSync daily brief — ${dateLabel}`,
    `Billed yesterday: ${formatRupees(y.total)} from ${y.bills} bills (${y.billedStores}/${y.activeStores} stores)`,
    "",
    ...section("Going quiet", p.quiet),
    ...section("Renewals", p.renewals),
    ...section("Trials ending", p.trialsEnding),
    ...section("Trials ended", p.trialsEnded),
    ...section("Stuck in setup", p.stuckSetup),
    ...section("New signups", p.signups),
    ...opsLine,
  ].join("\n");

  return { subject, html, text };
}
