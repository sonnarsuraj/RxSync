// The one-time welcome email a new owner gets right after joining. It has one job: make them feel welcomed and looked
// after, and show that the first win is small (one bill) and that a real person is a message away. The practical
// detail (the steps, the trial rule) follows, in plain words. Pure (no server code), so the text and its escaping are
// unit-tested.
import { BODY, C, HEAD, ctaButton, emailShell, esc } from "@/lib/email-ui";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

export type WelcomeLocale = "en" | "hi" | "mr";
export const SUPPORT_EMAIL = "support.rxsync@gmail.com";

type Copy = {
  /** Every function that takes a name copes with an empty one (no "Hi ,"). */
  subject: (name: string) => string;
  label: string;
  heading: (name: string) => string;
  sub: string;
  yourStore: string;
  intro: (store: string) => string;
  goalTitle: string;
  goalText: string;
  stepsTitle: string;
  steps: { title: string; text: string }[];
  cta: string;
  helpTitle: string;
  helpText: string;
  helpCta: string;
  emailLine: (email: string) => string;
  goodTitle: string;
  trial: string;
  nightly: string;
  signoff: string;
  signName: string;
  waMessage: (store: string) => string;
  footer: string;
};

const COPY: Record<WelcomeLocale, Copy> = {
  en: {
    subject: (n) => (n ? `Welcome to RxSync, ${n}! Let's get you to your first bill` : "Welcome to RxSync! Let's get you to your first bill"),
    label: "Welcome",
    heading: (n) => (n ? `Welcome aboard, ${n}!` : "Welcome aboard!"),
    sub: "We're so glad you're here.",
    yourStore: "your pharmacy",
    intro: (store) => `Thank you for choosing RxSync for ${store}. We built it to make your counter faster and your day calmer, and we'll be with you at every step.`,
    goalTitle: "Your first goal: just one bill",
    goalText: "That's all for today. Everything else can wait. A few medicines and one bill is already a great start.",
    stepsTitle: "Here's the easy path",
    steps: [
      { title: "Add your medicines", text: "Got an Excel list, or an export from your old software? Import it in one go. Starting fresh? Add them one by one." },
      { title: "Tell us how many you have", text: "One simple sheet: quantity, price and expiry." },
      { title: "Make your first bill", text: "Search or scan a medicine, then print the bill or send it on WhatsApp." },
    ],
    cta: "Start setting up",
    helpTitle: "You're not doing this alone",
    helpText: "Stuck, or short on time? Message me on WhatsApp and I'll help you personally. Send me your medicine list and we'll set it up for you.",
    helpCta: "Message me on WhatsApp",
    emailLine: (email) => `Prefer email? Write to ${email}.`,
    goodTitle: "Good to know",
    trial: "Your 14-day free trial starts with your first bill, and no later than 7 days after you joined, so there's no rush.",
    nightly: "Once you start billing, we'll email you your day's numbers every night.",
    signoff: "Warm regards,",
    signName: "Suraj",
    waMessage: (store) => `Hi Suraj, please help me set up my store ${store}.`,
    footer: "You're getting this one-time note because you just joined RxSync.",
  },
  hi: {
    subject: (n) => (n ? `RxSync में स्वागत है, ${n}! चलिए पहला बिल बनाते हैं` : "RxSync में स्वागत है! चलिए पहला बिल बनाते हैं"),
    label: "स्वागत",
    heading: (n) => (n ? `स्वागत है, ${n}!` : "स्वागत है!"),
    sub: "आप हमारे साथ हैं, यह हमारे लिए बहुत खुशी की बात है।",
    yourStore: "आपकी फ़ार्मेसी",
    intro: (store) => `${store} के लिए RxSync चुनने के लिए धन्यवाद। हमने इसे आपके काउंटर को तेज़ और आपके दिन को आसान बनाने के लिए बनाया है, और हर कदम पर हम आपके साथ हैं।`,
    goalTitle: "आपका पहला लक्ष्य: बस एक बिल",
    goalText: "आज के लिए बस इतना ही। बाकी सब बाद में हो सकता है। कुछ दवाएँ और एक बिल भी शानदार शुरुआत है।",
    stepsTitle: "यह रहा आसान रास्ता",
    steps: [
      { title: "अपनी दवाएँ जोड़ें", text: "आपके पास Excel सूची या पुराने सॉफ़्टवेयर का एक्सपोर्ट है? एक बार में इम्पोर्ट करें। नए सिरे से शुरू कर रहे हैं? एक-एक करके जोड़ें।" },
      { title: "बताइए कितनी दवाएँ हैं", text: "एक सरल शीट: मात्रा, कीमत और एक्सपायरी।" },
      { title: "पहला बिल बनाएँ", text: "दवा खोजें या स्कैन करें, फिर बिल प्रिंट करें या WhatsApp पर भेजें।" },
    ],
    cta: "सेटअप शुरू करें",
    helpTitle: "आप अकेले नहीं हैं",
    helpText: "अटक गए हैं या समय कम है? WhatsApp पर मुझे संदेश भेजें, मैं आपकी व्यक्तिगत रूप से मदद करूँगा। अपनी दवाओं की सूची भेज दें, हम आपके लिए सेटअप कर देंगे।",
    helpCta: "WhatsApp पर मुझे संदेश भेजें",
    emailLine: (email) => `ईमेल पसंद है? ${email} पर लिखें।`,
    goodTitle: "जानने योग्य बातें",
    trial: "आपका 14 दिन का मुफ़्त ट्रायल पहले बिल से शुरू होता है, और जुड़ने के 7 दिन बाद से देर नहीं होती, इसलिए कोई जल्दी नहीं।",
    nightly: "बिलिंग शुरू करने के बाद, हम हर रात आपको उस दिन के आँकड़े ईमेल करेंगे।",
    signoff: "सादर,",
    signName: "Suraj",
    waMessage: (store) => `नमस्ते Suraj, कृपया मेरा स्टोर ${store} सेटअप करने में मदद करें।`,
    footer: "यह एक बार का संदेश आपको इसलिए मिला है क्योंकि आप अभी RxSync से जुड़े हैं।",
  },
  mr: {
    subject: (n) => (n ? `RxSync मध्ये स्वागत, ${n}! चला पहिले बिल करूया` : "RxSync मध्ये स्वागत! चला पहिले बिल करूया"),
    label: "स्वागत",
    heading: (n) => (n ? `स्वागत आहे, ${n}!` : "स्वागत आहे!"),
    sub: "तुम्ही आमच्यासोबत आहात याचा आम्हाला खूप आनंद आहे.",
    yourStore: "तुमची फार्मसी",
    intro: (store) => `${store} साठी RxSync निवडल्याबद्दल धन्यवाद. तुमचे काउंटर जलद आणि तुमचा दिवस सोपा करण्यासाठी आम्ही हे बनवले आहे, आणि प्रत्येक पावलावर आम्ही तुमच्यासोबत आहोत.`,
    goalTitle: "तुमचे पहिले ध्येय: फक्त एक बिल",
    goalText: "आजसाठी एवढेच. बाकी सर्व नंतर होऊ शकते. काही औषधे आणि एक बिल देखील उत्तम सुरुवात आहे.",
    stepsTitle: "हा आहे सोपा मार्ग",
    steps: [
      { title: "तुमची औषधे जोडा", text: "तुमच्याकडे Excel यादी किंवा जुन्या सॉफ्टवेअरचा एक्सपोर्ट आहे? एकदाच इम्पोर्ट करा. नव्याने सुरू करताय? एकेक करून जोडा." },
      { title: "किती औषधे आहेत ते सांगा", text: "एक सोपी शीट: प्रमाण, किंमत आणि एक्स्पायरी." },
      { title: "पहिले बिल करा", text: "औषध शोधा किंवा स्कॅन करा, मग बिल प्रिंट करा किंवा WhatsApp वर पाठवा." },
    ],
    cta: "सेटअप सुरू करा",
    helpTitle: "तुम्ही एकटे नाही आहात",
    helpText: "अडचण आहे किंवा वेळ कमी आहे? WhatsApp वर मला संदेश पाठवा, मी तुम्हाला वैयक्तिकरित्या मदत करेन. तुमची औषधांची यादी पाठवा, आम्ही तुमच्यासाठी सेटअप करू.",
    helpCta: "WhatsApp वर मला संदेश पाठवा",
    emailLine: (email) => `ईमेल आवडतो? ${email} वर लिहा.`,
    goodTitle: "माहीत असावे असे",
    trial: "तुमचा 14 दिवसांचा मोफत ट्रायल पहिल्या बिलापासून सुरू होतो, आणि तुम्ही जोडल्यानंतर 7 दिवसांपेक्षा जास्त उशीर होत नाही, म्हणून घाई नाही.",
    nightly: "बिलिंग सुरू केल्यावर, आम्ही दर रात्री तुम्हाला त्या दिवसाचे आकडे ईमेल करू.",
    signoff: "सस्नेह,",
    signName: "Suraj",
    waMessage: (store) => `नमस्कार Suraj, कृपया माझे स्टोअर ${store} सेटअप करण्यास मदत करा.`,
    footer: "तुम्ही आत्ताच RxSync ला जोडले म्हणून हा एकदाचा संदेश तुम्हाला मिळाला आहे.",
  },
};

/** "Suraj Sonnar" -> "Suraj". Empty when there is no usable name, so a greeting never reads "Hi ,". */
export function firstName(full: string | null | undefined): string {
  return (full ?? "").trim().split(/\s+/)[0] ?? "";
}

export function buildWelcomeEmail(p: { locale: WelcomeLocale; ownerName?: string | null; storeName: string; baseUrl: string }): { subject: string; html: string; text: string } {
  const locale: WelcomeLocale = COPY[p.locale] ? p.locale : "en";
  const t = COPY[locale];
  const name = firstName(p.ownerName);
  const store = p.storeName.trim() || t.yourStore;
  const dashboard = `${p.baseUrl.replace(/\/+$/, "")}/dashboard`;
  const waUrl = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, t.waMessage(store));
  const subject = t.subject(name);

  const stepRows = t.steps
    .map(
      (s, i) => `<tr>
        <td width="44" valign="top" style="padding:12px 0"><div style="width:30px;height:30px;border-radius:15px;background:${C.sage};color:${C.onSage};text-align:center;font:700 14px/30px ${BODY}">${i + 1}</div></td>
        <td valign="top" style="padding:12px 0;border-bottom:1px dashed ${C.border}" class="rx-row">
          <p class="rx-ink" style="margin:0 0 3px;font:700 15px/1.4 ${HEAD};color:${C.ink}">${esc(s.title)}</p>
          <p class="rx-muted" style="margin:0;font:14px/1.6 ${BODY};color:${C.muted}">${esc(s.text)}</p>
        </td>
      </tr>`,
    )
    .join("");

  const body = `
    <tr><td class="rx-pad" style="padding:26px 28px 0">
      <p class="rx-ink" style="margin:0;font:16px/1.65 ${BODY};color:${C.ink}">${esc(t.intro(store))}</p>
    </td></tr>
    <tr><td class="rx-pad" style="padding:18px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td class="rx-soft" style="background:${C.sageSoft};border:1px solid ${C.border};border-radius:14px;padding:16px 18px">
          <p class="rx-ink" style="margin:0 0 4px;font:800 16px/1.4 ${HEAD};color:${C.ink}">${esc(t.goalTitle)}</p>
          <p class="rx-ink" style="margin:0;font:14px/1.6 ${BODY};color:${C.ink}">${esc(t.goalText)}</p>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:22px 28px 0">
      <p class="rx-ink" style="margin:0 0 2px;font:800 15px/1.4 ${HEAD};color:${C.ink}">${esc(t.stepsTitle)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${stepRows}</table>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:20px 28px 4px">${ctaButton(dashboard, t.cta)}</td></tr>
    <tr><td class="rx-pad" style="padding:20px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="border:1px solid ${C.border};border-radius:14px;padding:16px 18px" class="rx-row">
          <p class="rx-ink" style="margin:0 0 4px;font:800 15px/1.4 ${HEAD};color:${C.ink}">${esc(t.helpTitle)}</p>
          <p class="rx-muted" style="margin:0 0 8px;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.helpText)}</p>
          ${ctaButton(waUrl, t.helpCta, "outline")}
          <p class="rx-muted" style="margin:10px 0 0;font:13px/1.6 ${BODY};color:${C.muted}">${esc(t.emailLine(SUPPORT_EMAIL))}</p>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:20px 28px 0">
      <p class="rx-ink" style="margin:0 0 4px;font:700 13px/1.5 ${BODY};color:${C.ink}">${esc(t.goodTitle)}</p>
      <p class="rx-muted" style="margin:0 0 4px;font:13px/1.6 ${BODY};color:${C.muted}">${esc(t.trial)}</p>
      <p class="rx-muted" style="margin:0;font:13px/1.6 ${BODY};color:${C.muted}">${esc(t.nightly)}</p>
    </td></tr>
    <tr><td class="rx-pad" style="padding:22px 28px 26px">
      <p class="rx-ink" style="margin:0;font:14px/1.6 ${BODY};color:${C.ink}">${esc(t.signoff)}</p>
      <p class="rx-ink" style="margin:2px 0 0;font:800 16px/1.4 ${HEAD};color:${C.ink}">${esc(t.signName)}</p>
      <p class="rx-muted" style="margin:0;font:13px/1.5 ${BODY};color:${C.muted}">RxSync</p>
    </td></tr>`;

  const html = emailShell({ lang: locale, title: subject, preheader: `${t.sub} ${t.goalTitle}.`, label: t.label, heading: t.heading(name), subheading: t.sub, body, footer: esc(t.footer) });
  const text = [
    t.heading(name),
    t.sub,
    "",
    t.intro(store),
    "",
    t.goalTitle,
    t.goalText,
    "",
    t.stepsTitle,
    ...t.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`),
    "",
    `${t.cta}: ${dashboard}`,
    "",
    t.helpTitle,
    t.helpText,
    `${t.helpCta}: ${waUrl}`,
    t.emailLine(SUPPORT_EMAIL),
    "",
    t.goodTitle,
    t.trial,
    t.nightly,
    "",
    t.signoff,
    `${t.signName}, RxSync`,
  ].join("\n");
  return { subject, html, text };
}
