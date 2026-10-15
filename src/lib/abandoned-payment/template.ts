import { BODY, C, HEAD, ctaButton, emailShell, esc } from "@/lib/email-ui";

export type NudgeLocale = "en" | "hi" | "mr";

export type NudgePayload = {
  storeName: string;
  term: "6m" | "12m";
  months: number;
  /** Rupees the customer would pay now (credit already deducted for an upgrade). */
  amount: number;
  locale: NudgeLocale;
};

const COPY: Record<
  NudgeLocale,
  {
    subject: string;
    label: string;
    heading: string;
    intro: (store: string, pkg: string) => string;
    noCharge: string;
    pkg: { "6m": string; "12m": string };
    rows: { plan: string; price: string; length: string };
    months: (n: number) => string;
    cta: string;
    problem: string;
    alreadyPaid: string;
    support: (email: string, wa: string) => string;
    footer: string;
  }
> = {
  en: {
    subject: "Your RxSync plan is one step away",
    label: "Plan reminder",
    heading: "You are one step away",
    intro: (store, pkg) => `You started choosing the ${pkg} plan for ${store} but did not finish.`,
    noCharge: "Nothing was charged. Your records are safe and your pharmacy keeps working while you decide.",
    pkg: { "6m": "6-month", "12m": "12-month" },
    rows: { plan: "Plan", price: "Price", length: "Length" },
    months: (n) => `${n} months`,
    cta: "Complete my plan",
    problem: "If something went wrong while paying, just reply to this email or message us on WhatsApp and we will help.",
    alreadyPaid: "Already paid? Your plan activates by itself within a few minutes. You can ignore this email.",
    support: (email, wa) => `${email} · WhatsApp ${wa}`,
    footer: "You get this email once, only if you started a payment and did not finish it.",
  },
  hi: {
    subject: "आपका RxSync प्लान बस एक कदम दूर है",
    label: "प्लान रिमाइंडर",
    heading: "आप बस एक कदम दूर हैं",
    intro: (store, pkg) => `आपने ${store} के लिए ${pkg} प्लान चुनना शुरू किया था, पर पूरा नहीं हुआ।`,
    noCharge: "कुछ भी नहीं काटा गया। आपका डेटा सुरक्षित है और फ़ैसला लेने तक आपकी दुकान चलती रहेगी।",
    pkg: { "6m": "6 महीने के", "12m": "12 महीने के" },
    rows: { plan: "प्लान", price: "कीमत", length: "अवधि" },
    months: (n) => `${n} महीने`,
    cta: "मेरा प्लान पूरा करें",
    problem: "अगर भुगतान करते समय कोई दिक्कत आई थी, तो इस ईमेल का जवाब दें या हमें WhatsApp करें, हम मदद करेंगे।",
    alreadyPaid: "पहले ही भुगतान कर दिया? आपका प्लान कुछ मिनटों में अपने आप चालू हो जाता है। यह ईमेल अनदेखा करें।",
    support: (email, wa) => `${email} · WhatsApp ${wa}`,
    footer: "यह ईमेल एक ही बार आता है, और सिर्फ़ तब जब आपने भुगतान शुरू किया हो पर पूरा न किया हो।",
  },
  mr: {
    subject: "तुमचा RxSync प्लॅन फक्त एक पाऊल दूर आहे",
    label: "प्लॅन आठवण",
    heading: "तुम्ही फक्त एक पाऊल दूर आहात",
    intro: (store, pkg) => `तुम्ही ${store} साठी ${pkg} प्लॅन निवडायला सुरुवात केली होती, पण पूर्ण झाले नाही.`,
    noCharge: "काहीही कापले गेले नाही. तुमचा डेटा सुरक्षित आहे आणि निर्णय घेईपर्यंत तुमचे दुकान चालू राहील.",
    pkg: { "6m": "6 महिन्यांचा", "12m": "12 महिन्यांचा" },
    rows: { plan: "प्लॅन", price: "किंमत", length: "कालावधी" },
    months: (n) => `${n} महिने`,
    cta: "माझा प्लॅन पूर्ण करा",
    problem: "पेमेंट करताना काही अडचण आली असल्यास या ईमेलला उत्तर द्या किंवा आम्हाला WhatsApp करा, आम्ही मदत करू.",
    alreadyPaid: "आधीच पेमेंट केले? तुमचा प्लॅन काही मिनिटांत आपोआप सुरू होतो. हा ईमेल दुर्लक्षित करा.",
    support: (email, wa) => `${email} · WhatsApp ${wa}`,
    footer: "हा ईमेल एकदाच येतो, आणि फक्त तेव्हा जेव्हा तुम्ही पेमेंट सुरू केले पण पूर्ण केले नाही.",
  },
};

export function renderNudgeEmail(p: { payload: NudgePayload; url: string; supportEmail: string; whatsapp: string }) {
  const { payload, url } = p;
  const t = COPY[payload.locale] ?? COPY.en;
  const pkg = t.pkg[payload.term === "6m" ? "6m" : "12m"];
  const facts: [string, string][] = [
    [t.rows.plan, pkg],
    [t.rows.length, t.months(payload.months)],
    [t.rows.price, `₹${payload.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`],
  ];
  const rows = facts
    .map(
      ([k, v]) => `<tr>
        <td class="rx-muted rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:13px/1.4 ${BODY};color:${C.muted}">${esc(k)}</td>
        <td align="right" class="rx-ink rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:700 14px/1.4 ${BODY};color:${C.ink}">${esc(v)}</td>
      </tr>`,
    )
    .join("");

  const body = `
    <tr><td class="rx-pad" style="padding:24px 28px 0">
      <p class="rx-ink" style="margin:0 0 8px;font:15px/1.6 ${BODY};color:${C.ink}">${esc(t.intro(payload.storeName, pkg))}</p>
      <p class="rx-muted" style="margin:0 0 14px;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.noCharge)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:20px 28px 6px">${ctaButton(url, t.cta)}</td></tr>
    <tr><td class="rx-pad" style="padding:14px 28px 0">
      <p class="rx-muted" style="margin:0 0 8px;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.problem)}</p>
      <p class="rx-ink" style="margin:0;font:700 13px/1.6 ${HEAD};color:${C.ink}">${esc(t.support(p.supportEmail, p.whatsapp))}</p>
      <p class="rx-muted" style="margin:10px 0 0;font:13px/1.6 ${BODY};color:${C.muted}">${esc(t.alreadyPaid)}</p>
    </td></tr>`;

  const html = emailShell({
    lang: payload.locale,
    title: t.subject,
    preheader: t.intro(payload.storeName, pkg),
    label: t.label,
    heading: t.heading,
    body,
    footer: esc(t.footer),
  });
  const text = [
    t.heading,
    "",
    t.intro(payload.storeName, pkg),
    t.noCharge,
    "",
    ...facts.map(([k, v]) => `${k}: ${v}`),
    "",
    `${t.cta}: ${url}`,
    "",
    t.problem,
    t.support(p.supportEmail, p.whatsapp),
    t.alreadyPaid,
  ].join("\n");
  return { subject: t.subject, html, text };
}
