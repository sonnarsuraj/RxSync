// Shared building blocks for RxSync's HTML emails (daily sales report,
// renewal reminders, admin digest): the cream/sage palette from globals.css,
// fonts, escaping and money formatting. Pure, no Next/Node imports.

export const C = {
  cream: "#f8fafc",
  card: "#ffffff",
  sage: "#059669",
  sageDark: "#047857",
  sageSoft: "#e6efe3",
  ink: "#0f172a",
  muted: "#64748b",
  sand: "#f1f5f9",
  border: "#e2e8f0",
  amber: "#b45309",
  amberSoft: "#fbf1dc",
  red: "#dc2626",
  redSoft: "#f8e4dc",
  onSage: "#ffffff",
};

export const HEAD = "'Bricolage Grotesque','Segoe UI',Roboto,'Noto Sans Devanagari','Mangal',Helvetica,Arial,sans-serif";
export const BODY = "'Segoe UI',Roboto,'Noto Sans Devanagari','Mangal',Helvetica,Arial,sans-serif";

export function esc(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function formatRupees(value: unknown) {
  const n = Math.round(num(value));
  const abs = Math.abs(n).toLocaleString("en-IN");
  return n < 0 ? `−₹${abs}` : `₹${abs}`;
}

/**
 * Standard RxSync email frame: sage header (logo + label + title + subtitle),
 * the caller's body rows, a footer. `body` must be <tr> rows of a 600px table.
 */
export function emailShell(p: {
  lang: string;
  title: string;
  preheader: string;
  label: string;
  heading: string;
  subheading?: string;
  hero?: string; // extra HTML inside the header (e.g. a big status card)
  body: string;
  footer: string;
}) {
  const pad = "&#847;&zwnj;&nbsp;".repeat(40);
  return `<!doctype html>
<html lang="${esc(p.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(p.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;800&display=swap" rel="stylesheet">
<style>
  @media (max-width: 520px) { .rx-pad { padding-left: 16px !important; padding-right: 16px !important; } }
  @media (prefers-color-scheme: dark) {
    body, .rx-outer { background: #211c14 !important; }
    .rx-wrap { background: #2a2319 !important; box-shadow: none !important; }
    .rx-ink { color: #f3ead9 !important; }
    .rx-muted { color: #b3a488 !important; }
    .rx-row { border-bottom-color: #46392a !important; }
    .rx-soft { background: #362d20 !important; border-color: #46392a !important; }
    .rx-amber { background: #3a2e17 !important; }
    .rx-red { background: #3d231a !important; }
    .rx-foot { border-top-color: #46392a !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.cream}">${esc(p.preheader)}${pad}</div>
<table role="presentation" class="rx-outer" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}">
<tr><td align="center" style="padding:24px 10px">
  <table role="presentation" class="rx-wrap" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};border:1px solid ${C.border};border-radius:20px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,.10)">
    <tr><td bgcolor="${C.sage}" class="rx-pad" style="background:${C.sage};padding:22px 28px 26px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td valign="middle">
          <span style="display:inline-block;background:${C.onSage};color:${C.sage};border-radius:10px;padding:4px 9px;font:800 15px/1.2 ${HEAD};box-shadow:0 2px 0 ${C.sageDark}">Rx</span>
          <span style="font:800 18px/1.2 ${HEAD};color:${C.onSage};margin-left:6px">RxSync</span>
        </td>
        <td valign="middle" align="right" style="font:600 12px/1.3 ${BODY};color:${C.onSage};opacity:.9">${esc(p.label)}</td>
      </tr></table>
      <p style="margin:22px 0 2px;font:800 22px/1.25 ${HEAD};color:${C.onSage}">${esc(p.heading)}</p>
      ${p.subheading ? `<p style="margin:0;font:14px/1.4 ${BODY};color:${C.onSage};opacity:.85">${esc(p.subheading)}</p>` : ""}
      ${p.hero ?? ""}
    </td></tr>
    ${p.body}
    <tr><td class="rx-pad rx-foot rx-muted" style="padding:18px 28px 24px;border-top:1px solid ${C.border};font:12px/1.7 ${BODY};color:${C.muted}">
      ${p.footer}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** A primary call-to-action button (tactile sage, like the app's buttons). */
export function ctaButton(href: string, label: string, tone: "primary" | "outline" = "primary") {
  return tone === "primary"
    ? `<a href="${esc(href)}" style="display:inline-block;margin:4px;background:${C.sage};color:${C.onSage};text-decoration:none;font:700 15px/1 ${BODY};padding:14px 24px;border-radius:12px;border-bottom:3px solid ${C.sageDark}">${esc(label)}</a>`
    : `<a href="${esc(href)}" style="display:inline-block;margin:4px;background:${C.card};color:${C.sage};text-decoration:none;font:700 15px/1 ${BODY};padding:12px 22px;border-radius:12px;border:2px solid ${C.sage}">${esc(label)}</a>`;
}
