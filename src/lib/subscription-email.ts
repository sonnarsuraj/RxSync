import "server-only";
import { sendEmail } from "@/lib/email";
import { BODY, C, HEAD, ctaButton, emailShell, esc } from "@/lib/email-ui";
import { getAppBaseUrl } from "@/lib/app-url";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { formatDate } from "@/lib/utils";

type Locale = "en" | "hi" | "mr";
type Kind = "new" | "renew" | "upgrade";

const SUPPORT_EMAIL = "support.rxsync@gmail.com";

const COPY: Record<
  Locale,
  {
    subject: (pkg: string) => string;
    label: string;
    heading: Record<Kind, string>;
    intro: (store: string, pkg: string) => string;
    rows: { plan: string; paid: string; credit: string; receipt: string; from: string; until: string; length: string };
    months: (n: number) => string;
    pkg: { "6m": string; "12m": string };
    perks6: string;
    perks12: string;
    cta: string;
    receiptCta: string;
    help: string;
    helpLine: (email: string, wa: string) => string;
    footer: string;
  }
> = {
  en: {
    subject: (pkg) => `Your RxSync ${pkg} plan is active`,
    label: "Payment received",
    heading: { new: "Your plan is active", renew: "Your plan is extended", upgrade: "You are on the 12-month plan" },
    intro: (store, pkg) => `Thank you! The ${pkg} plan for ${store} is active. Here are the details for your records.`,
    rows: { plan: "Plan", paid: "Amount paid", credit: "Credit for unused time", receipt: "Receipt no.", from: "Active from", until: "Active until", length: "Length" },
    months: (n) => `${n} months`,
    pkg: { "6m": "6-month", "12m": "12-month" },
    perks6: "Everything included: billing, stock, GST, Udhaar and WhatsApp bills. Owner login on 1 computer + 1 phone or tablet.",
    perks12: "Everything included, plus staff, pharmacist and accountant logins and 2 computers + 1 phone or tablet for the owner.",
    cta: "Open my plan",
    receiptCta: "View receipt",
    help: "Need help?",
    helpLine: (email, wa) => `Write to ${email} or WhatsApp ${wa}. Please quote your receipt number.`,
    footer: "You get this email once for every payment made on RxSync.",
  },
  hi: {
    subject: (pkg) => `आपका RxSync ${pkg} प्लान चालू हो गया है`,
    label: "भुगतान प्राप्त हुआ",
    heading: { new: "आपका प्लान चालू हो गया", renew: "आपका प्लान बढ़ा दिया गया", upgrade: "अब आप 12 महीने के प्लान पर हैं" },
    intro: (store, pkg) => `धन्यवाद! ${store} का ${pkg} प्लान चालू है। आपके रिकॉर्ड के लिए विवरण नीचे हैं।`,
    rows: { plan: "प्लान", paid: "चुकाई गई राशि", credit: "बचे समय का क्रेडिट", receipt: "रसीद नं.", from: "शुरू", until: "तक चालू", length: "अवधि" },
    months: (n) => `${n} महीने`,
    pkg: { "6m": "6 महीने के", "12m": "12 महीने के" },
    perks6: "सब कुछ शामिल: बिलिंग, स्टॉक, GST, उधार और WhatsApp बिल। मालिक का लॉगिन 1 कंप्यूटर + 1 फ़ोन या टैबलेट पर।",
    perks12: "सब कुछ शामिल, साथ में स्टाफ, फार्मासिस्ट और अकाउंटेंट लॉगिन और मालिक के लिए 2 कंप्यूटर + 1 फ़ोन या टैबलेट।",
    cta: "मेरा प्लान खोलें",
    receiptCta: "रसीद देखें",
    help: "मदद चाहिए?",
    helpLine: (email, wa) => `${email} पर लिखें या WhatsApp करें ${wa}। कृपया अपना रसीद नंबर बताएं।`,
    footer: "RxSync पर हर भुगतान के लिए आपको यह ईमेल एक बार मिलता है।",
  },
  mr: {
    subject: (pkg) => `तुमचा RxSync ${pkg} प्लॅन सुरू झाला आहे`,
    label: "पेमेंट मिळाले",
    heading: { new: "तुमचा प्लॅन सुरू झाला", renew: "तुमचा प्लॅन वाढवला", upgrade: "तुम्ही आता 12 महिन्यांच्या प्लॅनवर आहात" },
    intro: (store, pkg) => `धन्यवाद! ${store} चा ${pkg} प्लॅन सुरू आहे. तुमच्या नोंदीसाठी तपशील खाली आहेत.`,
    rows: { plan: "प्लॅन", paid: "भरलेली रक्कम", credit: "उरलेल्या कालावधीचे क्रेडिट", receipt: "पावती क्र.", from: "सुरू", until: "पर्यंत सुरू", length: "कालावधी" },
    months: (n) => `${n} महिने`,
    pkg: { "6m": "6 महिन्यांचा", "12m": "12 महिन्यांचा" },
    perks6: "सर्व काही समाविष्ट: बिलिंग, स्टॉक, GST, उधारी आणि WhatsApp बिल. मालकाचा लॉगिन 1 कॉम्प्युटर + 1 फोन किंवा टॅबलेटवर.",
    perks12: "सर्व काही समाविष्ट, शिवाय स्टाफ, फार्मासिस्ट आणि अकाउंटंट लॉगिन आणि मालकासाठी 2 कॉम्प्युटर + 1 फोन किंवा टॅबलेट.",
    cta: "माझा प्लॅन उघडा",
    receiptCta: "पावती पहा",
    help: "मदत हवी आहे?",
    helpLine: (email, wa) => `${email} वर लिहा किंवा WhatsApp करा ${wa}. कृपया तुमचा पावती क्रमांक सांगा.`,
    footer: "RxSync वरील प्रत्येक पेमेंटसाठी हा ईमेल एकदाच येतो.",
  },
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export type SubscriptionEmailInput = {
  to: string;
  locale: Locale;
  storeName: string;
  storeId: number | null;
  term: "6m" | "12m";
  kind: Kind;
  amount: number;
  credit: number;
  receiptNumber: string;
  receiptId: number;
  periodStart: string;
  periodEnd: string;
  months: number;
};

/** "Your plan is active" email with the validity dates and support contact. Never throws. */
export async function sendSubscriptionActiveEmail(p: SubscriptionEmailInput) {
  try {
    const t = COPY[p.locale] ?? COPY.en;
    const pkg = t.pkg[p.term];
    const url = `${getAppBaseUrl()}/dashboard/settings?tab=subscription`;
    const facts: [string, string][] = [
      [t.rows.plan, `${pkg} · ${t.months(p.months)}`],
      [t.rows.paid, rupees(p.amount)],
      ...(p.credit > 0 ? ([[t.rows.credit, `− ${rupees(p.credit)}`]] as [string, string][]) : []),
      [t.rows.receipt, p.receiptNumber],
      [t.rows.from, formatDate(p.periodStart)],
      [t.rows.until, formatDate(p.periodEnd)],
    ];
    const rows = facts
      .map(
        ([k, v]) => `<tr>
        <td class="rx-muted rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:13px/1.4 ${BODY};color:${C.muted}">${esc(k)}</td>
        <td align="right" class="rx-ink rx-row" style="padding:10px 0;border-bottom:1px dashed ${C.border};font:700 14px/1.4 ${BODY};color:${C.ink}">${esc(v)}</td>
      </tr>`,
      )
      .join("");
    const perks = p.term === "12m" ? t.perks12 : t.perks6;

    const body = `
    <tr><td class="rx-pad" style="padding:24px 28px 0">
      <p class="rx-ink" style="margin:0 0 14px;font:15px/1.6 ${BODY};color:${C.ink}">${esc(t.intro(p.storeName, pkg))}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:16px 28px 0">
      <p class="rx-muted" style="margin:0;font:14px/1.6 ${BODY};color:${C.muted}">${esc(perks)}</p>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:20px 28px 6px">${ctaButton(`${getAppBaseUrl()}/subscription-receipt/${p.receiptId}`, t.receiptCta)}</td></tr>
    <tr><td class="rx-pad" style="padding:14px 28px 0">
      <p class="rx-ink" style="margin:0 0 4px;font:700 14px/1.6 ${HEAD};color:${C.ink}">${esc(t.help)}</p>
      <p class="rx-muted" style="margin:0;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.helpLine(SUPPORT_EMAIL, SUPPORT_WHATSAPP_NUMBER))}</p>
    </td></tr>`;

    const subject = t.subject(pkg);
    const html = emailShell({
      lang: p.locale,
      title: subject,
      preheader: t.intro(p.storeName, pkg),
      label: t.label,
      heading: t.heading[p.kind],
      body,
      footer: esc(t.footer),
    });
    const text = [
      t.heading[p.kind],
      "",
      t.intro(p.storeName, pkg),
      "",
      ...facts.map(([k, v]) => `${k}: ${v}`),
      "",
      perks,
      "",
      `${t.rows.receipt}: ${getAppBaseUrl()}/subscription-receipt/${p.receiptId}`,
      `${t.help} ${t.helpLine(SUPPORT_EMAIL, SUPPORT_WHATSAPP_NUMBER)}`,
      url,
    ].join("\n");

    await sendEmail({
      to: [p.to],
      subject,
      html,
      text,
      log: { kind: "subscription_active", storeId: p.storeId, locale: p.locale, trigger: "payment" },
    });
  } catch (err) {
    console.error("sendSubscriptionActiveEmail failed:", err);
  }
}

/** One short line to the support mailbox for every online payment, so nobody has to check the dashboard. */
export async function sendPaymentAlertEmail(p: {
  storeName: string;
  storeId: number | null;
  amount: number;
  term: "6m" | "12m";
  kind: Kind;
  receiptNumber: string;
  needsReview: boolean;
}) {
  try {
    const subject = `${p.needsReview ? "[Needs review] " : ""}Online payment ${rupees(p.amount)} · ${p.storeName}`;
    const text = `${p.storeName} (store ${p.storeId}) paid ${rupees(p.amount)} for ${p.term} (${p.kind}). Receipt ${p.receiptNumber}.${
      p.needsReview ? " The store is closed/suspended, so access was NOT restored: please check it." : ""
    }`;
    await sendEmail({
      to: [process.env.GMAIL_SMTP_USER || SUPPORT_EMAIL],
      subject,
      html: `<p style="font:14px/1.5 sans-serif">${esc(text)}</p>`,
      text,
      log: { kind: "payment_alert", storeId: p.storeId, trigger: "payment" },
    });
  } catch (err) {
    console.error("sendPaymentAlertEmail failed:", err);
  }
}

/** A refund was processed at Razorpay: the plan stays active until someone decides what to do. */
export async function sendRefundAlertEmail(p: {
  storeName: string;
  storeId: number | null;
  amount: number;
  paymentId: string;
  receiptNumber: string | null;
}) {
  try {
    const subject = `[Refund] ${rupees(p.amount)} refunded · ${p.storeName}`;
    const receipt = p.receiptNumber ? `, receipt ${p.receiptNumber}` : "";
    const text = `Razorpay refunded ${rupees(p.amount)} for ${p.storeName} (store ${p.storeId}), payment ${p.paymentId}${receipt}. The plan is still active: void the payment in /admin/payments if access should end.`;
    await sendEmail({
      to: [process.env.GMAIL_SMTP_USER || SUPPORT_EMAIL],
      subject,
      html: `<p style="font:14px/1.5 sans-serif">${esc(text)}</p>`,
      text,
      log: { kind: "refund_alert", storeId: p.storeId, trigger: "payment" },
    });
  } catch (err) {
    console.error("sendRefundAlertEmail failed:", err);
  }
}

/** A captured payment that cannot be turned into a plan (store deleted, amount differs): needs a human. */
export async function sendPaymentProblemEmail(p: { reason: string; orderId: string; paymentId: string; amount: number }) {
  try {
    const subject = `[Payment problem] ${rupees(p.amount)} · ${p.reason}`;
    const text = `Razorpay captured ${rupees(p.amount)} (payment ${p.paymentId}, order ${p.orderId}) but it could not be activated: ${p.reason}. Check it in the Razorpay dashboard and refund or fix by hand.`;
    await sendEmail({
      to: [process.env.GMAIL_SMTP_USER || SUPPORT_EMAIL],
      subject,
      html: `<p style="font:14px/1.5 sans-serif">${esc(text)}</p>`,
      text,
      log: { kind: "payment_problem", storeId: null, trigger: "payment" },
    });
  } catch (err) {
    console.error("sendPaymentProblemEmail failed:", err);
  }
}

