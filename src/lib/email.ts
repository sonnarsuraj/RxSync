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
    await logEmailSend(kind, true);
  } catch (error) {
    await logEmailSend(kind, false);
    throw error;
  }
}

// Counts sends for the admin Platform Limits page (Gmail caps a mailbox at
// roughly 500/day). Best-effort: a logging failure must never fail the email.
async function logEmailSend(kind: string, ok: boolean) {
  try {
    await createAdminClient().from("email_send_log").insert({ kind, ok });
  } catch {
    // ignore
  }
}
