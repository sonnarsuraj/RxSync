/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/welcome-email-content.ts and welcome-email-core.ts with a fake mail sender (nothing is ever emailed).
// Run: node scripts/test-welcome-email.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const c = load("src/lib/welcome-email-content.ts");
const core = load("src/lib/welcome-email-core.ts");

// ---- content
for (const locale of ["en", "hi", "mr"]) {
  const m = c.buildWelcomeEmail({ locale, ownerName: "Suraj Sonnar", storeName: "Kishor Medical", baseUrl: "https://app.example.com/" });
  eq(`${locale}: subject and heading use the first name only`, m.subject.includes("Suraj") && !m.subject.includes("Sonnar") && m.html.includes("Suraj") && !m.html.includes("Sonnar"), true);
  eq(`${locale}: opens the dashboard (trailing slash handled)`, m.html.includes('href="https://app.example.com/dashboard"'), true);
  eq(`${locale}: WhatsApp link goes to the support number`, m.html.includes("wa.me/919405978098"), true);
  eq(`${locale}: has 3 numbered steps`, [1, 2, 3].every((n) => m.text.includes(`${n}. `)), true);
  eq(`${locale}: text version has the dashboard link`, m.text.includes("https://app.example.com/dashboard"), true);
  eq(`${locale}: lang attribute is set`, m.html.includes(`lang="${locale}"`), true);
  eq(`${locale}: the WhatsApp message in the link is for the support person and names the store`, decodeURIComponent(m.html.split("wa.me/919405978098?text=")[1].split('"')[0]).includes("Kishor Medical"), true);
  eq(`${locale}: signed by Suraj`, m.text.trimEnd().endsWith("Suraj, RxSync"), true);
  eq(`${locale}: has the support e-mail address`, m.text.includes("support.rxsync@gmail.com"), true);
}

// ---- names
eq("first name", c.firstName("Suraj Sonnar"), "Suraj");
eq("extra spaces", c.firstName("  Asha   Patil "), "Asha");
eq("missing name gives an empty string (no fake name)", c.firstName(null), "");
eq("blank name gives an empty string", c.firstName("   "), "");
{
  const nameless = c.buildWelcomeEmail({ locale: "en", ownerName: "", storeName: "S", baseUrl: "https://x" });
  eq("no name: the heading is still a clean welcome", nameless.text.startsWith("Welcome aboard!"), true);
  eq("no name: nothing like ', !' or 'undefined' leaks in", /, !|undefined|null/.test(nameless.text + nameless.subject), false);
}

// ---- hostile input is escaped, never injected as HTML
const evil = c.buildWelcomeEmail({ locale: "en", ownerName: "<img src=x onerror=alert(1)>", storeName: '"><script>alert(2)</script>', baseUrl: "https://x" });
eq("no raw <script> from a store name", evil.html.includes("<script>alert(2)"), false);
eq("no raw <img> from an owner name", evil.html.includes("<img src=x"), false);
eq("an empty store name falls back to 'your pharmacy'", c.buildWelcomeEmail({ locale: "en", ownerName: "A", storeName: "   ", baseUrl: "https://x" }).text.includes("for your pharmacy"), true);
eq("an unknown language falls back to English", c.buildWelcomeEmail({ locale: "fr", ownerName: "A", storeName: "S", baseUrl: "https://x" }).text.includes("Welcome aboard, A!"), true);
eq("it opens with a warm welcome before any instructions", c.buildWelcomeEmail({ locale: "en", ownerName: "A", storeName: "S", baseUrl: "https://x" }).text.split("\n")[0], "Welcome aboard, A!");

// ---- the send-once rules (fake database + fake mailer)
const DAY = 86_400_000;
const now = new Date("2026-10-28T10:00:00Z");
function fakeAdmin({ store = { name: "Kishor Medical", created_at: new Date(now - 1 * DAY).toISOString() }, sentBefore = false, owner = { full_name: "Suraj Sonnar" } } = {}) {
  const rows = { stores: store, email_send_log: sentBefore ? [{ id: 1 }] : [], profiles: owner };
  const q = (table) => {
    const api = {
      select: () => api, eq: () => api, limit: () => api,
      maybeSingle: async () => ({ data: Array.isArray(rows[table]) ? rows[table][0] ?? null : rows[table] }),
      then: (res) => res({ data: rows[table] }),
    };
    return api;
  };
  return { from: q };
}
const run = async (opts, p = { storeId: 7, to: "owner@example.com", locale: "hi" }) => {
  const sent = [];
  const send = async (m) => { sent.push(m); return { ok: opts.sendOk !== false }; };
  const result = await core.sendWelcomeEmailWith({ admin: fakeAdmin(opts), send, baseUrl: "https://app.example.com", now }, p);
  return { result, sent };
};

(async () => {
  let r = await run({});
  eq("a new store gets exactly one welcome", [r.result.sent, r.sent.length], [true, 1]);
  eq("it goes to the owner's address in their language", [r.sent[0].to, r.sent[0].log.locale, r.sent[0].log.kind, r.sent[0].log.storeId], [["owner@example.com"], "hi", "welcome", 7]);
  r = await run({ sentBefore: true });
  eq("a second call sends nothing", [r.result.sent, r.result.reason, r.sent.length], [false, "already sent", 0]);
  r = await run({ store: { name: "Old Store", created_at: new Date(now - 40 * DAY).toISOString() } });
  eq("an old account is never mailed", [r.result.sent, r.result.reason, r.sent.length], [false, "store is not new", 0]);
  r = await run({ store: { name: "Day13", created_at: new Date(now - 13 * DAY).toISOString() } });
  eq("a 13-day-old store still counts as new", r.result.sent, true);
  r = await run({}, { storeId: 7, to: "", locale: "en" });
  eq("no address, no mail", [r.result.sent, r.sent.length], [false, 0]);
  r = await run({}, { storeId: 7, to: "not-an-email", locale: "en" });
  eq("a malformed address, no mail", r.result.sent, false);
  r = await run({ store: null });
  eq("a missing store, no mail", [r.result.sent, r.result.reason], [false, "no such store"]);
  r = await run({ sendOk: false });
  eq("a failed send is reported, not thrown", [r.result.sent, r.result.reason], [false, "mail failed"]);
  const boom = await core.sendWelcomeEmailWith({ admin: { from: () => { throw new Error("db down"); } }, send: async () => ({ ok: true }), baseUrl: "https://x", now }, { storeId: 1, to: "a@b.co", locale: "en" });
  eq("a database error never throws", [boom.sent, boom.reason], [false, "error"]);
  r = await run({}, { storeId: 7, to: "owner@example.com", locale: "de" });
  eq("an unknown language is mailed in English", r.sent[0].log.locale, "en");
  done();
})();
