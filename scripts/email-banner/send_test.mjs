// One-off manual check: sends a real email through Gmail SMTP so the animated
// GIF and CSS-animation layer can be inspected in an actual mail client, not
// just a browser preview. Not part of the app or CI — run by hand, then delete
// or ignore. Usage: node scripts/email-banner/send_test.mjs you@example.com
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import nodemailer from "nodemailer";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = {};
for (const raw of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#") || !line.includes("=")) continue;
  const i = line.indexOf("=");
  env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const pass = (env.GMAIL_APP_PASSWORD ?? env.gmail_app_password ?? "").replace(/\s+/g, "");
if (!pass) throw new Error("GMAIL_APP_PASSWORD / gmail_app_password not found in .env");

const to = process.argv[2] || "support.rxsync@gmail.com";

const { renderCodeEmail } = await import(pathToFileURL(path.join(root, "src/lib/email-template.ts")).href);
const { EMAIL_BANNER_GIF_BASE64 } = await import(pathToFileURL(path.join(root, "src/lib/email-banner.ts")).href);

const { subject, html, text } = renderCodeEmail({
  code: "73915284",
  to,
  kind: "verify",
  locale: "en",
  supportEmail: "support.rxsync@gmail.com",
});

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: { user: "support.rxsync@gmail.com", pass },
});

const info = await transporter.sendMail({
  from: "RxSync <support.rxsync@gmail.com>",
  to,
  subject: "[design check] " + subject,
  text,
  html,
  attachments: [
    { filename: "rxsync.gif", content: Buffer.from(EMAIL_BANNER_GIF_BASE64, "base64"), contentType: "image/gif", cid: "rxsync-banner", contentDisposition: "inline" },
  ],
});
console.log("sent:", info.messageId, info.response);
