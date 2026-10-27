// The one-time welcome email a new owner gets right after joining: what to do first, in order, with the trial rule in
// plain words and a way to reach a person. Pure (no server code), so the text and its escaping are unit-tested.
import { BODY, C, HEAD, ctaButton, emailShell, esc } from "@/lib/email-ui";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

export type WelcomeLocale = "en" | "hi" | "mr";
export const SUPPORT_EMAIL = "support.rxsync@gmail.com";

type Copy = {
  subject: (name: string) => string;
  label: string;
  heading: string;
  intro: (name: string, store: string) => string;
  steps: { title: string; text: string }[];
  trial: string;
  nightly: string;
  cta: string;
  waCta: string;
  waMessage: (store: string) => string;
  help: string;
  helpLine: (email: string, wa: string) => string;
  footer: string;
};

const COPY: Record<WelcomeLocale, Copy> = {
  en: {
    subject: (name) => `Welcome to RxSync, ${name}: your first 3 steps`,
    label: "Welcome",
    heading: "Welcome to RxSync",
    intro: (name, store) => `Hi ${name}, ${store} is ready. Here is the quickest way to your first bill.`,
    steps: [
      { title: "Add your medicines", text: "Import your Excel file or add them one by one. If you get stuck, we will set it up for you." },
      { title: "Enter your opening stock", text: "One sheet: how many you have, the price and the expiry." },
      { title: "Make your first bill", text: "Scan or search a medicine, then print the bill or share it on WhatsApp." },
    ],
    trial: "Your 14-day free trial starts with your first bill, and no later than 7 days after you joined.",
    nightly: "Once you start billing, you get your day's numbers by email every night.",
    cta: "Open RxSync",
    waCta: "Set it up for me (WhatsApp)",
    waMessage: (store) => `Hi RxSync, please help me set up my store ${store}.`,
    help: "Need a hand?",
    helpLine: (email, wa) => `Write to ${email} or WhatsApp ${wa}.`,
    footer: "You get this email once, when you join RxSync.",
  },
  hi: {
    subject: (name) => `RxSync में आपका स्वागत है, ${name}: पहले 3 कदम`,
    label: "स्वागत",
    heading: "RxSync में आपका स्वागत है",
    intro: (name, store) => `नमस्ते ${name}, ${store} तैयार है। पहला बिल बनाने का सबसे तेज़ रास्ता यह है।`,
    steps: [
      { title: "अपनी दवाएँ जोड़ें", text: "Excel फ़ाइल इम्पोर्ट करें या एक-एक करके जोड़ें। अटक जाएँ तो हम आपके लिए सेटअप कर देंगे।" },
      { title: "शुरुआती स्टॉक भरें", text: "एक शीट में: कितनी दवाएँ हैं, कीमत और एक्सपायरी।" },
      { title: "पहला बिल बनाएँ", text: "दवा स्कैन करें या खोजें, फिर बिल प्रिंट करें या WhatsApp पर भेजें।" },
    ],
    trial: "आपके 14 दिन के मुफ़्त ट्रायल की गिनती पहले बिल से शुरू होती है, और जुड़ने के 7 दिन बाद से देर नहीं होती।",
    nightly: "बिलिंग शुरू करने के बाद, हर रात आपको उस दिन के आँकड़े ईमेल पर मिलेंगे।",
    cta: "RxSync खोलें",
    waCta: "मेरे लिए सेटअप करें (WhatsApp)",
    waMessage: (store) => `नमस्ते RxSync, कृपया मेरा स्टोर ${store} सेटअप करने में मदद करें।`,
    help: "मदद चाहिए?",
    helpLine: (email, wa) => `${email} पर लिखें या WhatsApp करें ${wa}।`,
    footer: "यह ईमेल आपको एक बार मिलता है, जब आप RxSync से जुड़ते हैं।",
  },
  mr: {
    subject: (name) => `RxSync मध्ये स्वागत, ${name}: पहिल्या 3 पायऱ्या`,
    label: "स्वागत",
    heading: "RxSync मध्ये तुमचे स्वागत आहे",
    intro: (name, store) => `नमस्कार ${name}, ${store} तयार आहे. पहिले बिल करण्याचा सर्वात जलद मार्ग हा आहे.`,
    steps: [
      { title: "तुमची औषधे जोडा", text: "Excel फाइल इम्पोर्ट करा किंवा एकेक करून जोडा. अडचण आल्यास आम्ही तुमच्यासाठी सेटअप करू." },
      { title: "सुरुवातीचा साठा भरा", text: "एका शीटमध्ये: किती औषधे आहेत, किंमत आणि एक्स्पायरी." },
      { title: "पहिले बिल करा", text: "औषध स्कॅन करा किंवा शोधा, मग बिल प्रिंट करा किंवा WhatsApp वर पाठवा." },
    ],
    trial: "तुमच्या 14 दिवसांच्या मोफत ट्रायलची मोजणी पहिल्या बिलापासून सुरू होते, आणि तुम्ही जोडल्यानंतर 7 दिवसांपेक्षा जास्त उशीर होत नाही.",
    nightly: "बिलिंग सुरू केल्यावर, दर रात्री तुम्हाला त्या दिवसाचे आकडे ईमेलवर मिळतील.",
    cta: "RxSync उघडा",
    waCta: "माझ्यासाठी सेटअप करा (WhatsApp)",
    waMessage: (store) => `नमस्कार RxSync, कृपया माझे स्टोअर ${store} सेटअप करण्यास मदत करा.`,
    help: "मदत हवी आहे?",
    helpLine: (email, wa) => `${email} वर लिहा किंवा WhatsApp करा ${wa}.`,
    footer: "हा ईमेल तुम्हाला एकदाच येतो, जेव्हा तुम्ही RxSync ला जोडता.",
  },
};

/** "Suraj Sonnar" -> "Suraj". Falls back to a neutral word so the greeting never reads "Hi ,". */
export function firstName(full: string | null | undefined, locale: WelcomeLocale = "en"): string {
  const first = (full ?? "").trim().split(/\s+/)[0] ?? "";
  if (first) return first;
  return locale === "en" ? "there" : locale === "hi" ? "जी" : "मित्रा";
}

const prettyNumber = (n: string) => `+91 ${n.slice(0, 5)} ${n.slice(5)}`;

export function buildWelcomeEmail(p: { locale: WelcomeLocale; ownerName?: string | null; storeName: string; baseUrl: string }): { subject: string; html: string; text: string } {
  const t = COPY[p.locale] ?? COPY.en;
  const locale: WelcomeLocale = COPY[p.locale] ? p.locale : "en";
  const name = firstName(p.ownerName, locale);
  const store = p.storeName.trim() || "RxSync";
  const dashboard = `${p.baseUrl.replace(/\/+$/, "")}/dashboard`;
  const wa = prettyNumber(SUPPORT_WHATSAPP_NUMBER);
  const waUrl = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, t.waMessage(store));
  const subject = t.subject(name);

  const stepRows = t.steps
    .map(
      (s, i) => `<tr>
        <td width="44" valign="top" style="padding:10px 0"><div style="width:30px;height:30px;border-radius:15px;background:${C.sage};color:${C.onSage};text-align:center;font:700 14px/30px ${BODY}">${i + 1}</div></td>
        <td valign="top" style="padding:10px 0;border-bottom:1px dashed ${C.border}">
          <p class="rx-ink" style="margin:0 0 2px;font:700 15px/1.4 ${HEAD};color:${C.ink}">${esc(s.title)}</p>
          <p class="rx-muted" style="margin:0;font:14px/1.55 ${BODY};color:${C.muted}">${esc(s.text)}</p>
        </td>
      </tr>`,
    )
    .join("");

  const body = `
    <tr><td class="rx-pad" style="padding:24px 28px 0">
      <p class="rx-ink" style="margin:0 0 12px;font:15px/1.6 ${BODY};color:${C.ink}">${esc(t.intro(name, store))}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${stepRows}</table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:16px 28px 0">
      <p class="rx-ink" style="margin:0 0 8px;font:14px/1.6 ${BODY};color:${C.ink}">${esc(t.trial)}</p>
      <p class="rx-muted" style="margin:0;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.nightly)}</p>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:20px 28px 6px">${ctaButton(dashboard, t.cta)}${ctaButton(waUrl, t.waCta, "outline")}</td></tr>
    <tr><td class="rx-pad" style="padding:14px 28px 0">
      <p class="rx-ink" style="margin:0 0 4px;font:700 14px/1.6 ${HEAD};color:${C.ink}">${esc(t.help)}</p>
      <p class="rx-muted" style="margin:0;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.helpLine(SUPPORT_EMAIL, wa))}</p>
    </td></tr>`;

  const html = emailShell({ lang: locale, title: subject, preheader: t.intro(name, store), label: t.label, heading: t.heading, body, footer: esc(t.footer) });
  const text = [
    t.heading,
    "",
    t.intro(name, store),
    "",
    ...t.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`),
    "",
    t.trial,
    t.nightly,
    "",
    `${t.cta}: ${dashboard}`,
    `${t.waCta}: ${waUrl}`,
    "",
    `${t.help} ${t.helpLine(SUPPORT_EMAIL, wa)}`,
  ].join("\n");
  return { subject, html, text };
}
