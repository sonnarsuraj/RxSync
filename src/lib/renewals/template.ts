// Renewal / trial reminder email. Pure renderer (preview + resend re-render it
// from the stored payload). Tone escalates with the stage: sage → amber → red.

import { BODY, C, HEAD, ctaButton, emailShell, esc, formatRupees } from "@/lib/email-ui";
import type { RenewalStage } from "./stages";
import { PLAN_MONTHS, PLAN_PRICE, inr, type PlanTerm } from "@/lib/plans";

export type ReminderLocale = "en" | "hi" | "mr";

export type RenewalPayload = {
  stage: RenewalStage;
  storeName: string;
  periodEnd: string; // YYYY-MM-DD
  daysLeft: number;
  lockDate: string | null;
  amount: number; // per month, from the store's last payment (or list price)
  /** The store's recorded package. When set (or on a trial) the email quotes real package prices, not a per-month figure. */
  planTerm?: PlanTerm | null;
  locale: ReminderLocale;
};

type StageCopy = { subject: string; heading: string; body: string };
type Copy = {
  stages: Record<RenewalStage, StageCopy>;
  label: string;
  facts: { store: string; plan: string; trialEnds: string; validTill: string; daysLeft: string; access: string; amount: string };
  planTrial: string;
  planPro: string;
  perMonth: string;
  /** "₹4,999 for 12 months" */
  forMonths: (months: number, price: string) => string;
  accessUntil: (date: string) => string;
  accessPaused: string;
  days: (n: number) => string;
  overdue: (n: number) => string;
  ended: string;
  whatsapp: string;
  billing: string;
  dataSafe: string;
  alreadyPaid: string;
  waMessage: (store: string) => string;
  footer: (store: string) => string;
};

// Placeholders: {store} {date} {days} {lock}
const COPY: Record<ReminderLocale, Copy> = {
  en: {
    stages: {
      trial_3d: { subject: "Your RxSync free trial ends in {days} days", heading: "Your free trial ends in {days} days", body: "Your RxSync trial for {store} ends on {date}. Upgrade to Pro now and billing continues without a single break." },
      trial_1d: { subject: "Your RxSync free trial ends {days}", heading: "Your free trial ends {days}", body: "The trial for {store} ends on {date}. Upgrade today so your counter keeps billing tomorrow morning." },
      trial_ended: { subject: "Your RxSync free trial has ended", heading: "Your free trial has ended", body: "The trial for {store} ended on {date}, so billing is paused. Upgrade to Pro and you can bill again right away." },
      due_soon: { subject: "RxSync renewal due in {days} days", heading: "Your plan renews in {days} days", body: "{store} is paid until {date}. Renew now to avoid any interruption at the counter." },
      due_today: { subject: "RxSync renewal due {days}", heading: "Your plan is due {days}", body: "{store} is paid until {date}. Please renew so billing continues without interruption." },
      grace: { subject: "RxSync payment pending: billing stops after {lock}", heading: "Payment pending", body: "The plan for {store} expired on {date}. RxSync keeps working until {lock}. Please renew before then to avoid interruption." },
      final_warning: { subject: "Final reminder: RxSync billing stops after {lock}", heading: "Final reminder: billing stops after {lock}", body: "The payment for {store} has been pending since {date}. After {lock}, billing at your counter will stop until the plan is renewed." },
      lapsed: { subject: "Your RxSync access is paused", heading: "Your RxSync access is paused", body: "The payment for {store} has been pending since {date}, so billing is paused. Renew and access is restored right away." },
    },
    label: "Plan & billing",
    facts: { store: "Store", plan: "Plan", trialEnds: "Trial ends", validTill: "Paid until", daysLeft: "Time left", access: "Access", amount: "Renewal amount" },
    planTrial: "Free trial",
    planPro: "RxSync Pro",
    perMonth: "/ month",
    forMonths: (months, price) => `${price} for ${months} months`,
    accessUntil: (date) => `Working until ${date}`,
    accessPaused: "Paused",
    days: (n) => (n === 0 ? "Today" : n === 1 ? "1 day" : `${n} days`),
    overdue: (n) => `${n} ${n === 1 ? "day" : "days"} overdue`,
    ended: "Trial ended",
    whatsapp: "Renew on WhatsApp",
    billing: "View plan & billing",
    dataSafe: "Your data is completely safe. Nothing is deleted, whatever you decide.",
    alreadyPaid: "Already paid? Reply to this email or WhatsApp us your payment reference and we'll update it right away.",
    waMessage: (store) => `Hi RxSync team, I want to renew the RxSync plan for ${store}. Please share the payment details.`,
    footer: (store) => `This is an account email about ${store}'s RxSync plan.`,
  },
  hi: {
    stages: {
      trial_3d: { subject: "आपका RxSync फ्री ट्रायल {days} दिन में ख़त्म होगा", heading: "आपका फ्री ट्रायल {days} दिन में ख़त्म होगा", body: "{store} का RxSync ट्रायल {date} को ख़त्म होगा। अभी Pro लें, ताकि बिलिंग बिना रुके चलती रहे।" },
      trial_1d: { subject: "आपका RxSync फ्री ट्रायल {days} ख़त्म होगा", heading: "आपका फ्री ट्रायल {days} ख़त्म होगा", body: "{store} का ट्रायल {date} को ख़त्म होगा। आज ही अपग्रेड करें ताकि कल सुबह भी काउंटर पर बिलिंग चलती रहे।" },
      trial_ended: { subject: "आपका RxSync फ्री ट्रायल ख़त्म हो गया है", heading: "आपका फ्री ट्रायल ख़त्म हो गया है", body: "{store} का ट्रायल {date} को ख़त्म हो गया, इसलिए बिलिंग रुकी हुई है। Pro लेते ही आप तुरंत फिर से बिलिंग कर सकते हैं।" },
      due_soon: { subject: "RxSync रिन्यूअल {days} दिन में", heading: "आपका प्लान {days} दिन में रिन्यू होना है", body: "{store} का भुगतान {date} तक है। काउंटर पर कोई रुकावट न हो, इसलिए अभी रिन्यू करें।" },
      due_today: { subject: "RxSync रिन्यूअल {days} है", heading: "आपका प्लान {days} रिन्यू होना है", body: "{store} का भुगतान {date} तक है। कृपया रिन्यू करें ताकि बिलिंग बिना रुके चलती रहे।" },
      grace: { subject: "RxSync भुगतान बाकी: {lock} के बाद बिलिंग रुक जाएगी", heading: "भुगतान बाकी है", body: "{store} का प्लान {date} को ख़त्म हो गया। RxSync {lock} तक चलता रहेगा। रुकावट से बचने के लिए उससे पहले रिन्यू करें।" },
      final_warning: { subject: "आख़िरी रिमाइंडर: {lock} के बाद RxSync बिलिंग रुक जाएगी", heading: "आख़िरी रिमाइंडर: {lock} के बाद बिलिंग रुकेगी", body: "{store} का भुगतान {date} से बाकी है। {lock} के बाद, प्लान रिन्यू होने तक काउंटर पर बिलिंग रुक जाएगी।" },
      lapsed: { subject: "आपका RxSync एक्सेस रुका हुआ है", heading: "आपका RxSync एक्सेस रुका हुआ है", body: "{store} का भुगतान {date} से बाकी है, इसलिए बिलिंग रुकी हुई है। रिन्यू करते ही एक्सेस तुरंत वापस मिल जाएगा।" },
    },
    label: "प्लान और बिलिंग",
    facts: { store: "दुकान", plan: "प्लान", trialEnds: "ट्रायल ख़त्म", validTill: "भुगतान की वैधता", daysLeft: "बचा समय", access: "एक्सेस", amount: "रिन्यूअल राशि" },
    planTrial: "फ्री ट्रायल",
    planPro: "RxSync Pro",
    perMonth: "/ महीना",
    forMonths: (months, price) => `${months} महीने: ${price}`,
    accessUntil: (date) => `${date} तक चालू`,
    accessPaused: "रुका हुआ",
    days: (n) => (n === 0 ? "आज" : n === 1 ? "1 दिन" : `${n} दिन`),
    overdue: (n) => `${n} दिन से बाकी`,
    ended: "ट्रायल ख़त्म",
    whatsapp: "WhatsApp पर रिन्यू करें",
    billing: "प्लान और बिलिंग देखें",
    dataSafe: "आपका डेटा पूरी तरह सुरक्षित है। कुछ भी डिलीट नहीं होता।",
    alreadyPaid: "भुगतान कर दिया है? इस ईमेल का जवाब दें या WhatsApp पर भुगतान का रेफ़रेंस भेजें, हम तुरंत अपडेट कर देंगे।",
    waMessage: (store) => `नमस्ते RxSync टीम, मुझे ${store} का RxSync प्लान रिन्यू करना है। कृपया भुगतान की जानकारी भेजें।`,
    footer: (store) => `यह ${store} के RxSync प्लान से जुड़ा अकाउंट ईमेल है।`,
  },
  mr: {
    stages: {
      trial_3d: { subject: "तुमचा RxSync फ्री ट्रायल {days} दिवसांत संपेल", heading: "तुमचा फ्री ट्रायल {days} दिवसांत संपेल", body: "{store} चा RxSync ट्रायल {date} ला संपेल. आत्ताच Pro घ्या, म्हणजे बिलिंग न थांबता चालू राहील." },
      trial_1d: { subject: "तुमचा RxSync फ्री ट्रायल {days} संपेल", heading: "तुमचा फ्री ट्रायल {days} संपेल", body: "{store} चा ट्रायल {date} ला संपेल. आजच अपग्रेड करा, म्हणजे उद्या सकाळीही काउंटरवर बिलिंग चालू राहील." },
      trial_ended: { subject: "तुमचा RxSync फ्री ट्रायल संपला आहे", heading: "तुमचा फ्री ट्रायल संपला आहे", body: "{store} चा ट्रायल {date} ला संपला, त्यामुळे बिलिंग थांबलं आहे. Pro घेताच तुम्ही लगेच पुन्हा बिलिंग करू शकता." },
      due_soon: { subject: "RxSync रिन्यूअल {days} दिवसांत", heading: "तुमचा प्लान {days} दिवसांत रिन्यू करायचा आहे", body: "{store} चं पेमेंट {date} पर्यंत आहे. काउंटरवर कोणताही अडथळा येऊ नये म्हणून आत्ताच रिन्यू करा." },
      due_today: { subject: "RxSync रिन्यूअल {days} आहे", heading: "तुमचा प्लान {days} रिन्यू करायचा आहे", body: "{store} चं पेमेंट {date} पर्यंत आहे. बिलिंग न थांबता चालू राहण्यासाठी कृपया रिन्यू करा." },
      grace: { subject: "RxSync पेमेंट बाकी: {lock} नंतर बिलिंग थांबेल", heading: "पेमेंट बाकी आहे", body: "{store} चा प्लान {date} ला संपला. RxSync {lock} पर्यंत चालू राहील. अडथळा टाळण्यासाठी त्याआधी रिन्यू करा." },
      final_warning: { subject: "शेवटचं रिमाइंडर: {lock} नंतर RxSync बिलिंग थांबेल", heading: "शेवटचं रिमाइंडर: {lock} नंतर बिलिंग थांबेल", body: "{store} चं पेमेंट {date} पासून बाकी आहे. {lock} नंतर, प्लान रिन्यू होईपर्यंत काउंटरवर बिलिंग थांबेल." },
      lapsed: { subject: "तुमचा RxSync ॲक्सेस थांबला आहे", heading: "तुमचा RxSync ॲक्सेस थांबला आहे", body: "{store} चं पेमेंट {date} पासून बाकी आहे, त्यामुळे बिलिंग थांबलं आहे. रिन्यू करताच ॲक्सेस लगेच परत मिळेल." },
    },
    label: "प्लान आणि बिलिंग",
    facts: { store: "दुकान", plan: "प्लान", trialEnds: "ट्रायल संपतो", validTill: "पेमेंटची मुदत", daysLeft: "उरलेला वेळ", access: "ॲक्सेस", amount: "रिन्यूअल रक्कम" },
    planTrial: "फ्री ट्रायल",
    planPro: "RxSync Pro",
    perMonth: "/ महिना",
    forMonths: (months, price) => `${months} महिने: ${price}`,
    accessUntil: (date) => `${date} पर्यंत चालू`,
    accessPaused: "थांबलेला",
    days: (n) => (n === 0 ? "आज" : n === 1 ? "1 दिवस" : `${n} दिवस`),
    overdue: (n) => `${n} दिवसांपासून बाकी`,
    ended: "ट्रायल संपला",
    whatsapp: "WhatsApp वर रिन्यू करा",
    billing: "प्लान आणि बिलिंग पहा",
    dataSafe: "तुमचा डेटा पूर्णपणे सुरक्षित आहे. काहीही डिलीट होत नाही.",
    alreadyPaid: "पेमेंट केलं आहे? या ईमेलला उत्तर द्या किंवा WhatsApp वर पेमेंटचा रेफरन्स पाठवा, आम्ही लगेच अपडेट करू.",
    waMessage: (store) => `नमस्कार RxSync टीम, मला ${store} चा RxSync प्लान रिन्यू करायचा आहे. कृपया पेमेंटची माहिती पाठवा.`,
    footer: (store) => `हा ${store} च्या RxSync प्लानबद्दलचा अकाउंट ईमेल आहे.`,
  },
};

const LOCALE_TAG: Record<ReminderLocale, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };
const RELATIVE: Record<ReminderLocale, { today: string; tomorrow: string }> = {
  en: { today: "today", tomorrow: "tomorrow" },
  hi: { today: "आज", tomorrow: "कल" },
  mr: { today: "आज", tomorrow: "उद्या" },
};

function fmtDate(date: string, locale: ReminderLocale) {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

const TONE: Record<RenewalStage, "calm" | "warn" | "alert"> = {
  trial_3d: "calm",
  due_soon: "calm",
  trial_1d: "warn",
  due_today: "warn",
  grace: "warn",
  trial_ended: "alert",
  final_warning: "alert",
  lapsed: "alert",
};

export function renderRenewalEmail(params: {
  payload: RenewalPayload;
  whatsappUrl: string;
  billingUrl: string;
}): { subject: string; html: string; text: string } {
  const { payload: p, whatsappUrl, billingUrl } = params;
  const locale: ReminderLocale = p.locale in COPY ? p.locale : "en";
  const t = COPY[locale];
  const sc = t.stages[p.stage];
  const isTrial = p.stage.startsWith("trial");
  const date = fmtDate(p.periodEnd, locale);
  const lock = p.lockDate ? fmtDate(p.lockDate, locale) : "";
  const rel = p.daysLeft === 0 ? RELATIVE[locale].today : p.daysLeft === 1 ? RELATIVE[locale].tomorrow : String(Math.abs(p.daysLeft));
  const fill = (s: string) =>
    s.replaceAll("{store}", p.storeName).replaceAll("{date}", date).replaceAll("{lock}", lock).replaceAll("{days}", rel);

  const subject = fill(sc.subject);
  const heading = fill(sc.heading);
  const body = fill(sc.body);
  const tone = TONE[p.stage];
  const toneBg = tone === "alert" ? C.redSoft : tone === "warn" ? C.amberSoft : C.sageSoft;
  const toneFg = tone === "alert" ? C.red : tone === "warn" ? C.amber : C.sage;
  const toneCls = tone === "alert" ? "rx-red" : tone === "warn" ? "rx-amber" : "rx-soft";

  const timeLeft = p.stage === "trial_ended" ? t.ended : p.daysLeft >= 0 ? t.days(p.daysLeft) : t.overdue(-p.daysLeft);
  // Packages are prepaid for 6 or 12 months, so quote the real price for the period. A trial
  // store (or one with no package on record) is shown both options; only a paying store with
  // no package keeps the old per-month figure derived from its last payment.
  const packageLabel = (term: PlanTerm) => `${t.forMonths(PLAN_MONTHS[term], inr(PLAN_PRICE[term]))} + GST`;
  const amountLabel = p.planTerm
    ? packageLabel(p.planTerm)
    : isTrial
      ? `${packageLabel("6m")} · ${packageLabel("12m")}`
      : `${formatRupees(p.amount)} ${t.perMonth}`;
  const facts: [string, string][] = [
    [t.facts.store, p.storeName],
    [t.facts.plan, isTrial ? t.planTrial : t.planPro],
    [isTrial ? t.facts.trialEnds : t.facts.validTill, date],
    [t.facts.daysLeft, timeLeft],
    ...(p.lockDate && p.daysLeft < 0 ? ([[t.facts.access, p.stage === "lapsed" ? t.accessPaused : t.accessUntil(lock)]] as [string, string][]) : []),
    [t.facts.amount, amountLabel],
  ];
  const factRows = facts
    .map(
      ([k, v]) => `<tr>
        <td class="rx-muted rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:13px/1.4 ${BODY};color:${C.muted}">${esc(k)}</td>
        <td align="right" class="rx-ink rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:700 14px/1.4 ${BODY};color:${C.ink}">${esc(v)}</td>
      </tr>`,
    )
    .join("");

  const hero = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background:${C.sageDark};border-radius:16px">
    <tr><td style="padding:16px 20px">
      <p style="margin:0;font:800 30px/1.1 ${HEAD};color:${C.onSage}">${esc(timeLeft)}</p>
      <p style="margin:6px 0 0;font:14px/1.4 ${BODY};color:${C.onSage};opacity:.85">${esc(isTrial ? t.facts.trialEnds : t.facts.validTill)}: ${esc(date)}</p>
    </td></tr>
  </table>`;

  const bodyRows = `
    <tr><td class="rx-pad" style="padding:24px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="${toneCls}" style="background:${toneBg};border-radius:14px">
        <tr><td style="padding:16px 18px">
          <p style="margin:0 0 6px;font:800 17px/1.35 ${HEAD};color:${toneFg}">${esc(heading)}</p>
          <p class="rx-ink" style="margin:0;font:15px/1.6 ${BODY};color:${C.ink}">${esc(body)}</p>
        </td></tr>
      </table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:18px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${factRows}</table>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:24px 28px 4px">
      ${ctaButton(whatsappUrl, t.whatsapp)}
      ${ctaButton(billingUrl, t.billing, "outline")}
    </td></tr>
    <tr><td class="rx-pad" style="padding:14px 28px 6px">
      <p class="rx-muted" style="margin:0 0 6px;font:13px/1.6 ${BODY};color:${C.muted}">🔒 ${esc(t.dataSafe)}</p>
      <p class="rx-muted" style="margin:0;font:13px/1.6 ${BODY};color:${C.muted}">💬 ${esc(t.alreadyPaid)}</p>
    </td></tr>`;

  const html = emailShell({
    lang: locale,
    title: subject,
    preheader: body,
    label: t.label,
    heading: p.storeName,
    subheading: heading,
    hero,
    body: bodyRows,
    footer: `${esc(t.footer(p.storeName))}<br>&copy; ${new Date(`${p.periodEnd}T12:00:00Z`).getUTCFullYear()} RxSync Pharmacy ERP`,
  });

  const text = [heading, "", body, "", ...facts.map(([k, v]) => `${k}: ${v}`), "", `${t.whatsapp}: ${whatsappUrl}`, `${t.billing}: ${billingUrl}`, "", t.dataSafe, t.alreadyPaid].join("\n");
  return { subject, html, text };
}

export function renewalWhatsAppMessage(locale: ReminderLocale, storeName: string) {
  return COPY[locale in COPY ? locale : "en"].waMessage(storeName);
}
