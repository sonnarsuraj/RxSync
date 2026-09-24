// Pure rendering of the verification / password-reset code emails — no Next.js
// or Node imports, so it can be previewed and tested outside the app.
//
// Email clients can't run JavaScript and Gmail strips CSS animation, so the
// motion is layered: the header is an animated GIF (works everywhere, embedded
// via cid: so no hosting is needed), and the code tiles / steps use CSS
// animation as an enhancement for clients that allow it (Apple Mail, iOS Mail,
// Samsung Mail) while everyone else just sees the finished layout.

export type CodeEmailKind = "verify" | "reset";
export type EmailLocale = "en" | "hi" | "mr";

export const BANNER_CID = "rxsync-banner";

type KindCopy = {
  subject: (code: string) => string;
  preheader: (code: string) => string;
  heading: string;
  intro: string;
  codeLabel: string;
  steps: [string, string, string];
  ignore: string;
};

type Copy = {
  verify: KindCopy;
  reset: KindCopy;
  stepsTitle: string;
  copyHint: string;
  expiry: string;
  sentTo: (email: string) => string;
  help: string;
};

const COPY: Record<EmailLocale, Copy> = {
  en: {
    verify: {
      subject: (code) => `Your RxSync verification code: ${code}`,
      preheader: (code) => `Your code is ${code}. It only works for a short time.`,
      heading: "Verify your email",
      intro: "You're one step away from your RxSync account. Enter this code on the RxSync screen to verify your email.",
      codeLabel: "Your verification code",
      steps: [
        "Enter the code on the RxSync screen",
        "Add your medicines, or import them from Excel",
        "Make your first sale in Billing",
      ],
      ignore: "If you did not sign up for RxSync, you can ignore this email.",
    },
    reset: {
      subject: (code) => `Your RxSync password reset code: ${code}`,
      preheader: (code) => `Your reset code is ${code}. It only works for a short time.`,
      heading: "Reset your password",
      intro: "We got a request to reset your RxSync password. Enter this code on the RxSync screen and choose a new password.",
      codeLabel: "Your reset code",
      steps: ["Enter the code on the RxSync screen", "Choose a new password", "You're signed back in"],
      ignore: "If you did not ask to reset your password, you can ignore this email. Your password will not change.",
    },
    stepsTitle: "What happens next",
    copyHint: "Or copy it here:",
    expiry: "The code only works for a short time. Please do not share it with anyone.",
    sentTo: (email) => `This email was sent to ${email}.`,
    help: "Need help? Write to",
  },
  hi: {
    verify: {
      subject: (code) => `आपका RxSync वेरिफ़िकेशन कोड: ${code}`,
      preheader: (code) => `आपका कोड ${code} है। यह थोड़े समय के लिए ही चलता है।`,
      heading: "अपना ईमेल वेरिफ़ाई करें",
      intro: "आप अपने RxSync खाते से बस एक कदम दूर हैं। ईमेल वेरिफ़ाई करने के लिए यह कोड RxSync की स्क्रीन पर दर्ज करें।",
      codeLabel: "आपका वेरिफ़िकेशन कोड",
      steps: [
        "RxSync की स्क्रीन पर कोड दर्ज करें",
        "अपनी दवाइयाँ जोड़ें, या Excel से इम्पोर्ट करें",
        "बिलिंग में अपनी पहली बिक्री करें",
      ],
      ignore: "अगर आपने RxSync पर साइन अप नहीं किया है, तो इस ईमेल को अनदेखा कर दें।",
    },
    reset: {
      subject: (code) => `आपका RxSync पासवर्ड रीसेट कोड: ${code}`,
      preheader: (code) => `आपका रीसेट कोड ${code} है। यह थोड़े समय के लिए ही चलता है।`,
      heading: "अपना पासवर्ड रीसेट करें",
      intro: "हमें आपका RxSync पासवर्ड रीसेट करने का अनुरोध मिला है। यह कोड RxSync की स्क्रीन पर दर्ज करें और नया पासवर्ड चुनें।",
      codeLabel: "आपका रीसेट कोड",
      steps: ["RxSync की स्क्रीन पर कोड दर्ज करें", "नया पासवर्ड चुनें", "आप दोबारा साइन इन हो जाएंगे"],
      ignore: "अगर आपने पासवर्ड रीसेट के लिए नहीं कहा था, तो इस ईमेल को अनदेखा कर दें। आपका पासवर्ड नहीं बदलेगा।",
    },
    stepsTitle: "आगे क्या होगा",
    copyHint: "या इसे यहाँ से कॉपी करें:",
    expiry: "यह कोड थोड़े समय के लिए ही चलता है। कृपया इसे किसी के साथ साझा न करें।",
    sentTo: (email) => `यह ईमेल ${email} पर भेजा गया है।`,
    help: "मदद चाहिए? यहाँ लिखें:",
  },
  mr: {
    verify: {
      subject: (code) => `तुमचा RxSync व्हेरिफिकेशन कोड: ${code}`,
      preheader: (code) => `तुमचा कोड ${code} आहे. हा थोड्या वेळासाठीच चालतो.`,
      heading: "तुमचा ईमेल व्हेरिफाय करा",
      intro: "तुम्ही तुमच्या RxSync खात्यापासून फक्त एक पाऊल दूर आहात. ईमेल व्हेरिफाय करण्यासाठी हा कोड RxSync च्या स्क्रीनवर टाका.",
      codeLabel: "तुमचा व्हेरिफिकेशन कोड",
      steps: [
        "RxSync च्या स्क्रीनवर कोड टाका",
        "तुमची औषधे जोडा, किंवा Excel मधून इम्पोर्ट करा",
        "बिलिंगमध्ये तुमची पहिली विक्री करा",
      ],
      ignore: "तुम्ही RxSync साठी साइन अप केले नसेल, तर हा ईमेल दुर्लक्षित करा.",
    },
    reset: {
      subject: (code) => `तुमचा RxSync पासवर्ड रीसेट कोड: ${code}`,
      preheader: (code) => `तुमचा रीसेट कोड ${code} आहे. हा थोड्या वेळासाठीच चालतो.`,
      heading: "तुमचा पासवर्ड रीसेट करा",
      intro: "आम्हाला तुमचा RxSync पासवर्ड रीसेट करण्याची विनंती मिळाली आहे. हा कोड RxSync च्या स्क्रीनवर टाका आणि नवीन पासवर्ड निवडा.",
      codeLabel: "तुमचा रीसेट कोड",
      steps: ["RxSync च्या स्क्रीनवर कोड टाका", "नवीन पासवर्ड निवडा", "तुम्ही पुन्हा साइन इन व्हाल"],
      ignore: "तुम्ही पासवर्ड रीसेट करण्यास सांगितले नसेल, तर हा ईमेल दुर्लक्षित करा. तुमचा पासवर्ड बदलणार नाही.",
    },
    stepsTitle: "पुढे काय होईल",
    copyHint: "किंवा तो इथून कॉपी करा:",
    expiry: "हा कोड थोड्या वेळासाठीच चालतो. कृपया तो कोणाशीही शेअर करू नका.",
    sentTo: (email) => `हा ईमेल ${email} वर पाठवला आहे.`,
    help: "मदत हवी आहे? येथे लिहा:",
  },
};

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const FONT = "'Segoe UI',Roboto,'Noto Sans Devanagari','Mangal',Helvetica,Arial,sans-serif";
const MONO = "'Courier New',Courier,monospace";

export function renderCodeEmail(params: {
  code: string;
  to: string;
  kind: CodeEmailKind;
  locale: EmailLocale;
  supportEmail: string;
}): { subject: string; html: string; text: string } {
  const { code, to, kind, locale, supportEmail } = params;
  if (!/^\d{4,12}$/.test(code)) throw new Error("Verification code must be digits only.");

  const shared = COPY[locale];
  const c = shared[kind];
  const year = new Date().getFullYear();
  const digits = code.split("");

  const digitCells = digits
    .map((d, i) => {
      const tile = `<td class="rx-dg rx-d${i + 1} rx-digit" align="center" style="background:#14532d;border:1px solid #1e6b3a;color:#d9f99d;border-radius:10px;font:800 26px/1 ${MONO};padding:14px 0">${d}</td>`;
      return i < digits.length - 1 ? `${tile}<td width="6" style="width:6px;font-size:0;line-height:0">&nbsp;</td>` : tile;
    })
    .join("");

  const stepRows = c.steps
    .map(
      (label, i) => `<tr>
        <td class="rx-step rx-s${i + 1}" width="38" valign="top" style="padding:7px 0"><div style="width:26px;height:26px;line-height:26px;border-radius:13px;background:#84cc16;color:#14532d;text-align:center;font:800 13px/26px ${FONT}">${i + 1}</div></td>
        <td class="rx-step rx-s${i + 1} rx-text" valign="top" style="padding:8px 0;font:14px/1.5 ${FONT};color:#1c2b20">${esc(label)}</td>
      </tr>`,
    )
    .join("");

  const preheaderPad = "&#847;&zwnj;&nbsp;".repeat(40);

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(c.heading)}</title>
<style>
  @keyframes rx-pop { 0% { opacity: 0; transform: translateY(10px) scale(.8); } 60% { opacity: 1; transform: translateY(-3px) scale(1.06); } 100% { opacity: 1; transform: none; } }
  @keyframes rx-rise { 0% { opacity: 0; transform: translateY(8px); } 100% { opacity: 1; transform: none; } }
  @keyframes rx-glow { 0%, 100% { box-shadow: 0 0 0 0 rgba(132,204,22,0); } 50% { box-shadow: 0 0 0 6px rgba(132,204,22,.25); } }
  .rx-dg { animation: rx-pop .55s cubic-bezier(.2,.8,.2,1) both; }
  .rx-d1 { animation-delay: .10s; } .rx-d2 { animation-delay: .17s; } .rx-d3 { animation-delay: .24s; } .rx-d4 { animation-delay: .31s; }
  .rx-d5 { animation-delay: .38s; } .rx-d6 { animation-delay: .45s; } .rx-d7 { animation-delay: .52s; } .rx-d8 { animation-delay: .59s; }
  .rx-d9 { animation-delay: .66s; } .rx-d10 { animation-delay: .73s; } .rx-d11 { animation-delay: .80s; } .rx-d12 { animation-delay: .87s; }
  .rx-step { animation: rx-rise .5s ease both; }
  .rx-s1 { animation-delay: 1.0s; } .rx-s2 { animation-delay: 1.15s; } .rx-s3 { animation-delay: 1.3s; }
  .rx-copy { animation: rx-glow 2.4s ease-in-out 1.4s 3; }
  .rx-dg:hover { background: #166534 !important; }
  .rx-code { -webkit-user-select: all; user-select: all; }
  @media (max-width: 480px) {
    .rx-pad { padding-left: 20px !important; padding-right: 20px !important; }
    .rx-digit { font-size: 20px !important; padding-top: 11px !important; padding-bottom: 11px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .rx-outer { background: #0f1a13 !important; }
    .rx-wrap { background: #16261c !important; box-shadow: none !important; }
    .rx-h1 { color: #d9f99d !important; }
    .rx-text { color: #e6eee6 !important; }
    .rx-muted { color: #a9bcae !important; }
    .rx-note { background: #1d3025 !important; color: #cfe0d2 !important; }
    .rx-foot { border-top-color: #2c3d31 !important; color: #8fa394 !important; }
    .rx-copy { background: #25402e !important; color: #d9f99d !important; }
  }
  @media (prefers-reduced-motion: reduce) {
    .rx-dg, .rx-step, .rx-copy { animation: none !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f3efe2">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f3efe2">${esc(c.preheader(code))}${preheaderPad}</div>
<table role="presentation" class="rx-outer" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efe2">
<tr><td align="center" style="padding:24px 12px">
  <table role="presentation" class="rx-wrap" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 8px 30px rgba(20,83,45,.14)">
    <tr><td bgcolor="#14532d" style="background:#14532d;line-height:0;font-size:0"><img src="cid:${BANNER_CID}" width="560" height="150" alt="RxSync" style="display:block;width:100%;height:auto;border:0;color:#d9f99d;font:800 28px/150px ${FONT};text-align:center"></td></tr>
    <tr><td class="rx-pad" style="padding:28px 32px 6px">
      <h1 class="rx-h1" style="margin:0 0 10px;font:800 24px/1.25 ${FONT};color:#14532d">${esc(c.heading)}</h1>
      <p class="rx-text" style="margin:0 0 24px;font:15px/1.6 ${FONT};color:#1c2b20">${esc(c.intro)}</p>
      <p class="rx-muted" style="margin:0 0 8px;font:700 11px/1.4 ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:#5c6b5f">${esc(c.codeLabel)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>${digitCells}</tr></table>
      <p class="rx-code rx-muted" style="margin:14px 0 0;text-align:center;font:13px/1.6 ${FONT};color:#5c6b5f">${esc(shared.copyHint)}
        <span class="rx-copy" style="display:inline-block;font:800 17px/1.3 ${MONO};letter-spacing:2px;color:#14532d;background:#ecfccb;padding:3px 10px;border-radius:8px">${code}</span></p>
    </td></tr>
    <tr><td class="rx-pad" style="padding:22px 32px 4px">
      <p class="rx-muted" style="margin:0 0 4px;font:700 11px/1.4 ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:#5c6b5f">${esc(shared.stepsTitle)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stepRows}</table>
    </td></tr>
    <tr><td class="rx-pad" style="padding:14px 32px 6px">
      <div class="rx-note" style="border-left:3px solid #84cc16;background:#f7f9ee;border-radius:0 10px 10px 0;padding:12px 14px;font:13px/1.6 ${FONT};color:#3f4f43">${esc(shared.expiry)}<br>${esc(c.ignore)}</div>
    </td></tr>
    <tr><td class="rx-pad rx-foot" style="padding:18px 32px 26px;border-top:1px solid #edf0e4;font:12px/1.7 ${FONT};color:#7a8a7d">
      ${esc(shared.sentTo(to))}<br>
      ${esc(shared.help)} <a href="mailto:${esc(supportEmail)}" style="color:#14532d;font-weight:700;text-decoration:none">${esc(supportEmail)}</a><br>
      &copy; ${year} RxSync Pharmacy ERP
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    c.heading,
    "",
    c.intro,
    "",
    `${c.codeLabel}: ${code}`,
    "",
    `${shared.stepsTitle}:`,
    ...c.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    shared.expiry,
    c.ignore,
    "",
    "— RxSync",
    shared.sentTo(to),
  ].join("\n");

  return { subject: c.subject(code), html, text };
}
