import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { cookies } from "next/headers";
import { defaultLocale, isSupportedLocale, type Locale } from "@/i18n/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { EMAIL_BANNER_GIF_BASE64 } from "@/lib/email-banner";
import { BANNER_CID, renderCodeEmail, type CodeEmailKind } from "@/lib/email-template";

export type { CodeEmailKind };

// Sends through the dedicated support mailbox with a Gmail App Password. The
// env var is read under both spellings because the local .env was set up with
// the lowercase name — use GMAIL_APP_PASSWORD in Vercel (env names are
// case-sensitive there).
const SMTP_USER = process.env.GMAIL_SMTP_USER || "support.rxsync@gmail.com";

let cachedTransporter: Transporter | null = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  const pass = (process.env.GMAIL_APP_PASSWORD ?? process.env.gmail_app_password ?? "").replace(/\s+/g, "");
  if (!pass) {
    throw new Error("Email sending is not configured: GMAIL_APP_PASSWORD is missing.");
  }
  cachedTransporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: SMTP_USER, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return cachedTransporter;
}

async function emailLocale(): Promise<Locale> {
  const value = (await cookies()).get("locale")?.value;
  return isSupportedLocale(value) ? value : defaultLocale;
}

// `code` is digits only (it comes from Supabase's admin generateLink); the
// template rejects anything else before it can reach the HTML.
export async function sendCodeEmail(to: string, code: string, kind: CodeEmailKind) {
  const { subject, html, text } = renderCodeEmail({
    code,
    to,
    kind,
    locale: await emailLocale(),
    supportEmail: SMTP_USER,
  });

  try {
    await getTransporter().sendMail({
      from: `RxSync <${SMTP_USER}>`,
      to,
      subject,
      text,
      html,
      // The animated header is embedded in the message itself (cid:), so it shows
      // without hosting the image anywhere or needing a public site URL.
      attachments: [
        {
          filename: "rxsync.gif",
          content: Buffer.from(EMAIL_BANNER_GIF_BASE64, "base64"),
          contentType: "image/gif",
          cid: BANNER_CID,
          contentDisposition: "inline",
        },
      ],
    });
    // The subject carries the code itself, so it is never logged.
    await logEmailSend({ kind, ok: true, recipients: [to] });
  } catch (error) {
    await logEmailSend({ kind, ok: false, recipients: [to], error: errorMessage(error) });
    throw error;
  }
}

export type EmailLogEntry = {
  kind: string;
  ok: boolean;
  recipients: string[];
  subject?: string;
  error?: string;
  storeId?: number | null;
  reportDate?: string | null;
  locale?: string | null;
  trigger?: string | null;
  payload?: unknown;
};

// Generic send used by report emails. Never throws: the result says whether
// it went out, and every attempt (sent or failed) lands in email_send_log so
// /admin/emails can list, preview and resend it.
export async function sendEmail(params: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  log: Omit<EmailLogEntry, "ok" | "recipients" | "subject" | "error">;
}): Promise<{ ok: boolean; logId: number | null; error?: string }> {
  const { to, subject, html, text, log } = params;
  try {
    await getTransporter().sendMail({ from: `RxSync <${SMTP_USER}>`, to, subject, text, html });
    const logId = await logEmailSend({ ...log, ok: true, recipients: to, subject });
    return { ok: true, logId };
  } catch (error) {
    const message = errorMessage(error);
    const logId = await logEmailSend({ ...log, ok: false, recipients: to, subject, error: message });
    return { ok: false, logId, error: message };
  }
}

function errorMessage(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

// Every send is logged for the admin Platform Limits + Email Management pages
// (Gmail caps a mailbox at roughly 500 recipients/day). Best-effort: a logging
// failure must never fail the email.
async function logEmailSend(entry: EmailLogEntry): Promise<number | null> {
  try {
    const { data } = await createAdminClient()
      .from("email_send_log")
      .insert({
        kind: entry.kind,
        ok: entry.ok,
        recipients: entry.recipients,
        recipient_count: Math.max(1, entry.recipients.length),
        subject: entry.subject ?? null,
        error: entry.error ?? null,
        store_id: entry.storeId ?? null,
        report_date: entry.reportDate ?? null,
        locale: entry.locale ?? null,
        trigger: entry.trigger ?? null,
        payload: entry.payload ?? null,
      })
      .select("id")
      .single<{ id: number }>();
    return data?.id ?? null;
  } catch {
    return null;
  }
}
