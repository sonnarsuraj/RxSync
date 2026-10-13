import "server-only";
import { sendEmail } from "@/lib/email";
import { BODY, C, HEAD, ctaButton, emailShell, esc } from "@/lib/email-ui";
import { getAppBaseUrl } from "@/lib/app-url";
import type { DeviceClass } from "@/lib/device-info";

type Locale = "en" | "hi" | "mr";

const COPY: Record<
  Locale,
  {
    subject: string;
    label: string;
    heading: string;
    intro: string;
    deviceRow: string;
    timeRow: string;
    typeRow: string;
    typeDesktop: string;
    typeMobile: string;
    itsYou: string;
    notYou: string;
    cta: string;
    footer: string;
  }
> = {
  en: {
    subject: "New device signed in to your RxSync account",
    label: "Security notice",
    heading: "A new device signed in",
    intro: "Your RxSync account was just used from a browser we haven't seen on your account recently.",
    deviceRow: "Device",
    timeRow: "Time (IST)",
    typeRow: "Type",
    typeDesktop: "Computer",
    typeMobile: "Phone or tablet",
    itsYou: "If this was you, there is nothing to do.",
    notYou: "If it wasn't you, change your password now and sign that device out from Settings → Security & Password → Active devices.",
    cta: "Review active devices",
    footer: "You get this email only when a new browser or device signs in to your account.",
  },
  hi: {
    subject: "आपके RxSync अकाउंट में नया डिवाइस साइन इन हुआ",
    label: "सुरक्षा सूचना",
    heading: "एक नया डिवाइस साइन इन हुआ",
    intro: "आपका RxSync अकाउंट अभी एक ऐसे ब्राउज़र से इस्तेमाल हुआ जो हाल में आपके अकाउंट पर नहीं देखा गया था।",
    deviceRow: "डिवाइस",
    timeRow: "समय (IST)",
    typeRow: "प्रकार",
    typeDesktop: "कंप्यूटर",
    typeMobile: "फ़ोन या टैबलेट",
    itsYou: "अगर यह आप थे, तो कुछ करने की ज़रूरत नहीं।",
    notYou: "अगर यह आप नहीं थे, तो अभी पासवर्ड बदलें और सेटिंग्स → सुरक्षा और पासवर्ड → सक्रिय डिवाइस से उस डिवाइस को साइन आउट करें।",
    cta: "सक्रिय डिवाइस देखें",
    footer: "यह ईमेल तभी आता है जब आपके अकाउंट में कोई नया ब्राउज़र या डिवाइस साइन इन करता है।",
  },
  mr: {
    subject: "तुमच्या RxSync अकाउंटमध्ये नवीन डिव्हाइस साइन इन झाले",
    label: "सुरक्षा सूचना",
    heading: "एक नवीन डिव्हाइस साइन इन झाले",
    intro: "तुमचे RxSync अकाउंट नुकतेच अशा ब्राउझरमधून वापरले गेले जे अलीकडे तुमच्या अकाउंटवर दिसले नव्हते.",
    deviceRow: "डिव्हाइस",
    timeRow: "वेळ (IST)",
    typeRow: "प्रकार",
    typeDesktop: "कॉम्प्युटर",
    typeMobile: "फोन किंवा टॅबलेट",
    itsYou: "हे तुम्हीच असाल तर काहीही करायची गरज नाही.",
    notYou: "हे तुम्ही नसाल तर आत्ताच पासवर्ड बदला आणि सेटिंग्ज → सुरक्षा आणि पासवर्ड → सक्रिय डिव्हाइस मधून ते डिव्हाइस साइन आउट करा.",
    cta: "सक्रिय डिव्हाइस पहा",
    footer: "तुमच्या अकाउंटमध्ये नवीन ब्राउझर किंवा डिव्हाइस साइन इन झाल्यावरच हा ईमेल येतो.",
  },
};

/**
 * "A new device signed in" security email. Sent (from the server, after the response) when
 * public.claim_session reports `new_device`: a session on a browser+OS this account hasn't used
 * in the last 30 days, while the account does have history. Never throws.
 */
export async function sendNewDeviceEmail(p: {
  to: string;
  locale: Locale;
  deviceLabel: string;
  deviceClass: DeviceClass;
  storeId: number | null;
}) {
  try {
    const t = COPY[p.locale] ?? COPY.en;
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    const url = `${getAppBaseUrl()}/dashboard/settings?tab=security`;
    const facts: [string, string][] = [
      [t.deviceRow, p.deviceLabel || "—"],
      [t.typeRow, p.deviceClass === "mobile" ? t.typeMobile : t.typeDesktop],
      [t.timeRow, when],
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
      <p class="rx-ink" style="margin:0 0 14px;font:15px/1.6 ${BODY};color:${C.ink}">${esc(t.intro)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:18px 28px 0">
      <p class="rx-muted" style="margin:0 0 6px;font:14px/1.6 ${BODY};color:${C.muted}">${esc(t.itsYou)}</p>
      <p class="rx-ink" style="margin:0;font:700 14px/1.6 ${HEAD};color:${C.ink}">${esc(t.notYou)}</p>
    </td></tr>
    <tr><td align="center" class="rx-pad" style="padding:22px 28px 6px">${ctaButton(url, t.cta)}</td></tr>`;

    const html = emailShell({
      lang: p.locale,
      title: t.subject,
      preheader: t.intro,
      label: t.label,
      heading: t.heading,
      body,
      footer: esc(t.footer),
    });
    const text = [t.heading, "", t.intro, "", ...facts.map(([k, v]) => `${k}: ${v}`), "", t.itsYou, t.notYou, "", `${t.cta}: ${url}`].join("\n");

    await sendEmail({
      to: [p.to],
      subject: t.subject,
      html,
      text,
      log: { kind: "new_device_signin", storeId: p.storeId, locale: p.locale, trigger: "login" },
    });
  } catch (err) {
    console.error("sendNewDeviceEmail failed:", err);
  }
}
