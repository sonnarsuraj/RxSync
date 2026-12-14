import { useState } from 'react';

// First screen on a new computer (nothing downloaded yet): a visual 3-step guide that
// explains, in plain shop language, that RxSync needs the internet ONCE to sign in and copy
// the shop's medicines. After that the counter bills even without internet.
// Works fully offline (inline SVG + CSS animation, no images or network).

type Lang = 'en' | 'hi' | 'mr';
const LANG_KEY = 'rx_offline_lang';

const T: Record<
  Lang,
  {
    title: string;
    sub: string;
    steps: { title: string; text: string }[];
    after: string;
    afterText: string;
    online: string;
    offline: string;
    signIn: string;
    tip: string;
  }
> = {
  en: {
    title: 'Set up this computer — only once',
    sub: 'RxSync needs the internet one time on this computer. After that, the counter bills even when the internet is off.',
    steps: [
      {
        title: 'Connect to the internet',
        text: "Wi-Fi, cable or your phone's hotspot. Only this first time.",
      },
      {
        title: 'Sign in',
        text: 'Same email and password (or Google) you use on the website.',
      },
      {
        title: 'Medicines come to this computer',
        text: 'Your medicines, stock and customers are copied here. Takes about a minute.',
      },
    ],
    after: 'Done! Now billing works without internet',
    afterText:
      'Bills are saved on this computer and sent to RxSync by themselves when the internet comes back.',
    online: 'Internet is connected',
    offline: 'No internet yet. Connect, then press "Sign in now".',
    signIn: 'Sign in now',
    tip: "No Wi-Fi at the shop? Turn on your phone's hotspot and connect this computer to it for a minute.",
  },
  hi: {
    title: 'इस कंप्यूटर को तैयार करें — बस एक बार',
    sub: 'इस कंप्यूटर पर RxSync को सिर्फ़ एक बार इंटरनेट चाहिए। उसके बाद इंटरनेट बंद होने पर भी काउंटर पर बिल बनते रहेंगे।',
    steps: [
      {
        title: 'इंटरनेट चालू करें',
        text: 'Wi-Fi, केबल या फ़ोन का हॉटस्पॉट। सिर्फ़ इस पहली बार।',
      },
      {
        title: 'लॉगिन करें',
        text: 'वही ईमेल और पासवर्ड (या Google) जो वेबसाइट पर इस्तेमाल करते हैं।',
      },
      {
        title: 'दवाइयाँ इस कंप्यूटर में आ जाएँगी',
        text: 'आपकी दवाइयाँ, स्टॉक और ग्राहक यहाँ कॉपी होंगे। लगभग एक मिनट लगेगा।',
      },
    ],
    after: 'हो गया! अब बिना इंटरनेट के बिलिंग',
    afterText:
      'बिल कंप्यूटर में सुरक्षित रहते हैं और इंटरनेट आते ही अपने-आप RxSync में चले जाते हैं।',
    online: 'इंटरनेट चालू है',
    offline: 'अभी इंटरनेट नहीं है। इंटरनेट चालू करके "अभी लॉगिन करें" दबाएँ।',
    signIn: 'अभी लॉगिन करें',
    tip: 'दुकान पर Wi-Fi नहीं है? फ़ोन का हॉटस्पॉट चालू करें और एक मिनट के लिए कंप्यूटर को उससे जोड़ें।',
  },
  mr: {
    title: 'हा कॉम्प्युटर तयार करा — फक्त एकदाच',
    sub: 'या कॉम्प्युटरवर RxSync ला फक्त एकदा इंटरनेट लागतं. त्यानंतर इंटरनेट बंद असलं तरी काउंटरवर बिलं बनत राहतात.',
    steps: [
      {
        title: 'इंटरनेट चालू करा',
        text: 'Wi-Fi, केबल किंवा फोनचा हॉटस्पॉट. फक्त या पहिल्या वेळी.',
      },
      {
        title: 'लॉगिन करा',
        text: 'वेबसाइटवर वापरता तोच ईमेल आणि पासवर्ड (किंवा Google).',
      },
      {
        title: 'औषधं या कॉम्प्युटरमध्ये येतील',
        text: 'तुमची औषधं, स्टॉक आणि ग्राहक इथे कॉपी होतील. साधारण एक मिनिट लागेल.',
      },
    ],
    after: 'झालं! आता इंटरनेटशिवाय बिलिंग',
    afterText:
      'बिलं कॉम्प्युटरमध्ये सुरक्षित राहतात आणि इंटरनेट आलं की आपोआप RxSync मध्ये जातात.',
    online: 'इंटरनेट चालू आहे',
    offline: 'अजून इंटरनेट नाही. इंटरनेट चालू करून "आता लॉगिन करा" दाबा.',
    signIn: 'आता लॉगिन करा',
    tip: 'दुकानात Wi-Fi नाही? फोनचा हॉटस्पॉट चालू करा आणि एक मिनिटासाठी कॉम्प्युटर त्याला जोडा.',
  },
};

function readLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'hi' || v === 'mr' || v === 'en') return v;
  } catch {
    // ignore
  }
  return 'en';
}

function WifiIcon() {
  return (
    <svg viewBox="0 0 48 48" className="frg-icon" aria-hidden>
      <path className="frg-wave frg-wave-3" d="M6 19a26 26 0 0 1 36 0" />
      <path className="frg-wave frg-wave-2" d="M12 25.5a17 17 0 0 1 24 0" />
      <path className="frg-wave frg-wave-1" d="M18 32a8.5 8.5 0 0 1 12 0" />
      <circle cx="24" cy="38" r="2.6" className="frg-fill" />
    </svg>
  );
}

function SignInIcon() {
  return (
    <svg viewBox="0 0 48 48" className="frg-icon" aria-hidden>
      <rect x="9" y="8" width="30" height="34" rx="5" className="frg-line" />
      <circle cx="24" cy="20" r="5" className="frg-line" />
      <path d="M15 34c2-5 5.5-7 9-7s7 2 9 7" className="frg-line" />
      <path d="M31 36l3 3 6-7" className="frg-tick" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 48 48" className="frg-icon" aria-hidden>
      <rect x="6" y="10" width="36" height="24" rx="3" className="frg-line" />
      <path d="M18 40h12M24 34v6" className="frg-line" />
      <g className="frg-drop">
        <path d="M24 14v11M19.5 21l4.5 4.5 4.5-4.5" className="frg-line" />
      </g>
      <rect
        x="12"
        y="29"
        width="24"
        height="2.4"
        rx="1.2"
        className="frg-track"
      />
      <rect
        x="12"
        y="29"
        width="24"
        height="2.4"
        rx="1.2"
        className="frg-bar"
      />
    </svg>
  );
}

const ICONS = [WifiIcon, SignInIcon, DownloadIcon];

export function FirstRunGuide({
  online,
  onSignIn,
}: {
  online: boolean;
  onSignIn: () => void;
}) {
  const [lang, setLang] = useState<Lang>(readLang);
  const t = T[lang];

  function chooseLang(next: Lang) {
    setLang(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
  }

  return (
    <div className="card frg">
      <div className="frg-langs" role="group" aria-label="Language">
        {(
          [
            ['en', 'English'],
            ['hi', 'हिंदी'],
            ['mr', 'मराठी'],
          ] as const
        ).map(([code, label]) => (
          <button
            key={code}
            type="button"
            className={`frg-lang ${lang === code ? 'frg-lang-on' : ''}`}
            onClick={() => chooseLang(code)}
          >
            {label}
          </button>
        ))}
      </div>

      <h2 className="frg-title">{t.title}</h2>
      <p className="frg-sub">{t.sub}</p>

      <ol className="frg-steps">
        {t.steps.map((s, i) => {
          const Icon = ICONS[i];
          return (
            <li key={i} className={`frg-step frg-step-${i + 1}`}>
              <div className="frg-badge">
                <Icon />
                <span className="frg-num">{i + 1}</span>
              </div>
              <div>
                <strong>{s.title}</strong>
                <p>{s.text}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="frg-after">
        <svg viewBox="0 0 24 24" className="frg-after-icon" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <path d="M7.5 12.5l3 3 6-6.5" />
        </svg>
        <div>
          <strong>{t.after}</strong>
          <p>{t.afterText}</p>
        </div>
      </div>

      <div
        className={`frg-status ${online ? 'frg-status-on' : 'frg-status-off'}`}
      >
        <span className="frg-dot" />
        <span>{online ? t.online : t.offline}</span>
        <button
          type="button"
          className="btn btn-primary frg-cta"
          onClick={onSignIn}
          disabled={!online}
        >
          {t.signIn}
        </button>
      </div>
      {!online ? <p className="frg-tip">{t.tip}</p> : null}
    </div>
  );
}
