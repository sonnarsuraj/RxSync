// Pure rendering of the daily sales summary email — no Next.js or Node
// imports, so it can be previewed (admin /admin/emails) and tested standalone.
//
// Table-based layout with inline styles (Gmail drops most <style> rules), in
// the app's cream/sage theme. A <style> block adds dark mode + phone tweaks for
// clients that honour it; everyone else gets the light layout, which is the
// designed default. No images at all, so nothing is blocked by "load images".

import type { DailySummaryPayload, SummaryLocale } from "./types";

const C = {
  cream: "#f7f1e6",
  card: "#fffdf7",
  sage: "#4b7355",
  sageDark: "#3a5a42",
  sageSoft: "#e6efe3",
  ink: "#33291c",
  muted: "#7d7059",
  sand: "#f1e9d9",
  border: "#e2d6bd",
  amber: "#8a5a12",
  amberSoft: "#fbf1dc",
  red: "#a03c22",
  redSoft: "#f8e4dc",
  onSage: "#fff8ea",
};

const HEAD = "'Bricolage Grotesque','Segoe UI',Roboto,'Noto Sans Devanagari','Mangal',Helvetica,Arial,sans-serif";
const BODY = "'Segoe UI',Roboto,'Noto Sans Devanagari','Mangal',Helvetica,Arial,sans-serif";

type Copy = {
  subject: (p: { store: string; amount: string; bills: number; date: string }) => string;
  preheader: (p: { amount: string; bills: number; delta: string }) => string;
  reportTitle: string;
  sample: string;
  totalLabel: string;
  tillTime: (time: string) => string;
  fullDay: string;
  vsPrevDay: string;
  vsLastWeek: (weekday: string) => string;
  noCompare: string;
  bills: string;
  avgBill: string;
  grossProfit: string;
  margin: (pct: string) => string;
  itemsSold: string;
  freeUnits: (n: number) => string;
  payments: string;
  mode: Record<string, string>;
  share: string;
  modeHeader: string;
  money: string;
  collectedCounter: string;
  udhaarRecovered: string;
  totalReceived: string;
  udhaarGiven: string;
  refunds: (n: number) => string;
  cancelled: (n: number) => string;
  expenses: string;
  discount: string;
  gst: string;
  topMedicines: string;
  medicine: string;
  qty: string;
  amount: string;
  team: string;
  member: string;
  highlights: string;
  busiestHour: string;
  biggestBill: string;
  customers: string;
  customersLine: (unique: number, fresh: number, walkIn: number) => string;
  attention: string;
  lowStock: (n: number) => string;
  expiring: (n: number) => string;
  expired: (n: number) => string;
  allClear: string;
  left: (qty: number, reorder: number) => string;
  expiresOn: (date: string, batch: string) => string;
  andMore: (n: number) => string;
  monthSoFar: (month: string) => string;
  monthLine: (bills: number) => string;
  noSales: string;
  profitNote: string;
  cta: string;
  footerWhy: (store: string) => string;
  footerManage: string;
  sentTo: (emails: string) => string;
};

const COPY: Record<SummaryLocale, Copy> = {
  en: {
    subject: ({ store, amount, bills, date }) => `📊 ${store} · ${amount} from ${bills} ${bills === 1 ? "bill" : "bills"} · ${date}`,
    preheader: ({ amount, bills, delta }) => `${amount} in sales from ${bills} ${bills === 1 ? "bill" : "bills"}${delta ? ` · ${delta}` : ""}. Your full day at a glance.`,
    reportTitle: "Daily Sales Report",
    sample: "Sample",
    totalLabel: "Total sales",
    tillTime: (time) => `till ${time}`,
    fullDay: "full day",
    vsPrevDay: "vs previous day",
    vsLastWeek: (weekday) => `vs last ${weekday}`,
    noCompare: "no sales to compare",
    bills: "Bills",
    avgBill: "Average bill",
    grossProfit: "Gross profit",
    margin: (pct) => `${pct} margin`,
    itemsSold: "Units sold",
    freeUnits: (n) => `+${n} free`,
    payments: "How customers paid",
    mode: { cash: "Cash", upi: "UPI", card: "Card", credit: "Udhaar (credit)" },
    share: "Share",
    modeHeader: "Mode",
    money: "Money in & out",
    collectedCounter: "Received at counter",
    udhaarRecovered: "Old udhaar recovered",
    totalReceived: "Total money received",
    udhaarGiven: "Given on udhaar",
    refunds: (n) => `Refunds on returns (${n})`,
    cancelled: (n) => `Cancelled bills (${n})`,
    expenses: "Store expenses",
    discount: "Discount given",
    gst: "GST collected",
    topMedicines: "Top selling medicines",
    medicine: "Medicine",
    qty: "Qty",
    amount: "Amount",
    team: "Billing by team",
    member: "Billed by",
    highlights: "Highlights",
    busiestHour: "Busiest hour",
    biggestBill: "Biggest bill",
    customers: "Customers",
    customersLine: (u, f, w) => `${u} named customers · ${w} walk-in bills · ${f} new added`,
    attention: "Needs your attention",
    lowStock: (n) => `${n} ${n === 1 ? "medicine is" : "medicines are"} low on stock`,
    expiring: (n) => `${n} ${n === 1 ? "batch expires" : "batches expire"} within 30 days`,
    expired: (n) => `${n} expired ${n === 1 ? "batch is" : "batches are"} still in stock`,
    allClear: "All clear: no low-stock or expiry alerts today.",
    left: (qty, reorder) => `${qty} left · reorder at ${reorder}`,
    expiresOn: (date, batch) => `Batch ${batch} · expires ${date}`,
    andMore: (n) => `+ ${n} more in RxSync`,
    monthSoFar: (month) => `${month} so far`,
    monthLine: (bills) => `from ${bills} ${bills === 1 ? "bill" : "bills"} this month`,
    noSales: "No sales have been recorded in this period yet.",
    profitNote: "Gross profit = sale value before GST minus purchase cost of the units sold (including free units).",
    cta: "Open RxSync dashboard",
    footerWhy: (store) => `You are receiving this because daily sales emails are turned on for ${store}.`,
    footerManage: "Change language, add an email address or turn this off in Settings → Email Reports.",
    sentTo: (emails) => `Sent to ${emails}`,
  },
  hi: {
    subject: ({ store, amount, bills, date }) => `📊 ${store} · ${bills} बिल से ${amount} की बिक्री · ${date}`,
    preheader: ({ amount, bills, delta }) => `${bills} बिल से ${amount} की बिक्री${delta ? ` · ${delta}` : ""}। आपके पूरे दिन का हिसाब एक नज़र में।`,
    reportTitle: "दैनिक बिक्री रिपोर्ट",
    sample: "नमूना",
    totalLabel: "कुल बिक्री",
    tillTime: (time) => `${time} तक`,
    fullDay: "पूरा दिन",
    vsPrevDay: "पिछले दिन की तुलना में",
    vsLastWeek: (weekday) => `पिछले ${weekday} की तुलना में`,
    noCompare: "तुलना के लिए बिक्री नहीं",
    bills: "बिल",
    avgBill: "औसत बिल",
    grossProfit: "सकल मुनाफ़ा",
    margin: (pct) => `${pct} मार्जिन`,
    itemsSold: "बिकी हुई यूनिट",
    freeUnits: (n) => `+${n} मुफ़्त`,
    payments: "ग्राहकों ने कैसे भुगतान किया",
    mode: { cash: "नकद", upi: "UPI", card: "कार्ड", credit: "उधार" },
    share: "हिस्सा",
    modeHeader: "तरीका",
    money: "आया और गया पैसा",
    collectedCounter: "काउंटर पर मिला",
    udhaarRecovered: "पुराना उधार वसूला",
    totalReceived: "कुल मिला पैसा",
    udhaarGiven: "उधार पर दिया",
    refunds: (n) => `वापसी पर रिफ़ंड (${n})`,
    cancelled: (n) => `रद्द बिल (${n})`,
    expenses: "दुकान के खर्च",
    discount: "दी गई छूट",
    gst: "वसूला गया GST",
    topMedicines: "सबसे ज़्यादा बिकी दवाइयाँ",
    medicine: "दवा",
    qty: "मात्रा",
    amount: "रक़म",
    team: "टीम द्वारा बिलिंग",
    member: "बिल बनाने वाले",
    highlights: "ख़ास बातें",
    busiestHour: "सबसे व्यस्त घंटा",
    biggestBill: "सबसे बड़ा बिल",
    customers: "ग्राहक",
    customersLine: (u, f, w) => `${u} नाम वाले ग्राहक · ${w} बिना नाम के बिल · ${f} नए जोड़े`,
    attention: "इन पर ध्यान दें",
    lowStock: (n) => `${n} दवाइयों का स्टॉक कम है`,
    expiring: (n) => `${n} बैच 30 दिनों में एक्सपायर होंगे`,
    expired: (n) => `${n} एक्सपायर बैच अभी भी स्टॉक में हैं`,
    allClear: "सब ठीक है: आज स्टॉक या एक्सपायरी का कोई अलर्ट नहीं।",
    left: (qty, reorder) => `${qty} बचे · ${reorder} पर दोबारा मँगाएँ`,
    expiresOn: (date, batch) => `बैच ${batch} · ${date} को एक्सपायर`,
    andMore: (n) => `+ ${n} और, RxSync में देखें`,
    monthSoFar: (month) => `${month} में अब तक`,
    monthLine: (bills) => `इस महीने ${bills} बिल से`,
    noSales: "इस अवधि में अभी तक कोई बिक्री दर्ज नहीं हुई है।",
    profitNote: "सकल मुनाफ़ा = GST से पहले बिक्री मूल्य में से बिकी यूनिट (मुफ़्त यूनिट सहित) की ख़रीद लागत घटाकर।",
    cta: "RxSync डैशबोर्ड खोलें",
    footerWhy: (store) => `आपको यह ईमेल इसलिए मिला क्योंकि ${store} के लिए दैनिक बिक्री ईमेल चालू है।`,
    footerManage: "भाषा बदलने, ईमेल पता जोड़ने या इसे बंद करने के लिए Settings → Email Reports खोलें।",
    sentTo: (emails) => `${emails} को भेजा गया`,
  },
  mr: {
    subject: ({ store, amount, bills, date }) => `📊 ${store} · ${bills} बिलांमधून ${amount} विक्री · ${date}`,
    preheader: ({ amount, bills, delta }) => `${bills} बिलांमधून ${amount} विक्री${delta ? ` · ${delta}` : ""}. तुमच्या दिवसाचा संपूर्ण हिशोब एका नजरेत.`,
    reportTitle: "दैनिक विक्री अहवाल",
    sample: "नमुना",
    totalLabel: "एकूण विक्री",
    tillTime: (time) => `${time} पर्यंत`,
    fullDay: "संपूर्ण दिवस",
    vsPrevDay: "आदल्या दिवसाच्या तुलनेत",
    vsLastWeek: (weekday) => `मागच्या ${weekday}च्या तुलनेत`,
    noCompare: "तुलनेसाठी विक्री नाही",
    bills: "बिलं",
    avgBill: "सरासरी बिल",
    grossProfit: "एकूण नफा",
    margin: (pct) => `${pct} मार्जिन`,
    itemsSold: "विकलेली युनिट्स",
    freeUnits: (n) => `+${n} मोफत`,
    payments: "ग्राहकांनी कसे पैसे दिले",
    mode: { cash: "रोख", upi: "UPI", card: "कार्ड", credit: "उधार" },
    share: "हिस्सा",
    modeHeader: "प्रकार",
    money: "आलेले आणि गेलेले पैसे",
    collectedCounter: "काउंटरवर मिळाले",
    udhaarRecovered: "जुनी उधारी वसूल",
    totalReceived: "एकूण मिळालेले पैसे",
    udhaarGiven: "उधारीवर दिले",
    refunds: (n) => `परताव्यावर रिफंड (${n})`,
    cancelled: (n) => `रद्द केलेली बिलं (${n})`,
    expenses: "दुकानाचा खर्च",
    discount: "दिलेली सूट",
    gst: "जमा झालेला GST",
    topMedicines: "सर्वाधिक विकली गेलेली औषधं",
    medicine: "औषध",
    qty: "नग",
    amount: "रक्कम",
    team: "टीमनुसार बिलिंग",
    member: "बिल करणारे",
    highlights: "ठळक मुद्दे",
    busiestHour: "सर्वात गर्दीचा तास",
    biggestBill: "सर्वात मोठं बिल",
    customers: "ग्राहक",
    customersLine: (u, f, w) => `${u} नाव असलेले ग्राहक · ${w} नावाशिवाय बिलं · ${f} नवीन जोडले`,
    attention: "याकडे लक्ष द्या",
    lowStock: (n) => `${n} औषधांचा स्टॉक कमी आहे`,
    expiring: (n) => `${n} बॅच ३० दिवसांत एक्सपायर होतील`,
    expired: (n) => `${n} एक्सपायर झालेल्या बॅच अजून स्टॉकमध्ये आहेत`,
    allClear: "सगळं ठीक आहे: आज स्टॉक किंवा एक्सपायरीचा कोणताही अलर्ट नाही.",
    left: (qty, reorder) => `${qty} शिल्लक · ${reorder} ला पुन्हा मागवा`,
    expiresOn: (date, batch) => `बॅच ${batch} · ${date} ला एक्सपायर`,
    andMore: (n) => `+ आणखी ${n}, RxSync मध्ये पहा`,
    monthSoFar: (month) => `${month} मध्ये आतापर्यंत`,
    monthLine: (bills) => `या महिन्यात ${bills} बिलांमधून`,
    noSales: "या कालावधीत अजून कोणतीही विक्री नोंदलेली नाही.",
    profitNote: "एकूण नफा = GST आधीची विक्री किंमत वजा विकलेल्या युनिट्सची (मोफत युनिट्ससह) खरेदी किंमत.",
    cta: "RxSync डॅशबोर्ड उघडा",
    footerWhy: (store) => `${store} साठी दैनिक विक्री ईमेल चालू असल्यामुळे तुम्हाला हा ईमेल आला आहे.`,
    footerManage: "भाषा बदलण्यासाठी, ईमेल पत्ता जोडण्यासाठी किंवा हे बंद करण्यासाठी Settings → Email Reports उघडा.",
    sentTo: (emails) => `${emails} ला पाठवले`,
  },
};

const LOCALE_TAG: Record<SummaryLocale, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };

function esc(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function formatRupees(value: unknown) {
  const n = Math.round(num(value));
  const abs = Math.abs(n).toLocaleString("en-IN");
  return n < 0 ? `−₹${abs}` : `₹${abs}`;
}

const int = (v: unknown) => Math.round(num(v)).toLocaleString("en-IN");

function istDate(date: string, locale: SummaryLocale, opts: Intl.DateTimeFormatOptions) {
  // date is YYYY-MM-DD; noon UTC keeps it on the same calendar day in IST.
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], { ...opts, timeZone: "Asia/Kolkata" }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

function istTime(iso: string, locale: SummaryLocale) {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(
    new Date(iso),
  );
}

function hourLabel(hour: number, locale: SummaryLocale) {
  const fmt = new Intl.DateTimeFormat(LOCALE_TAG[locale], { hour: "numeric", timeZone: "UTC" });
  return `${fmt.format(new Date(Date.UTC(2000, 0, 1, hour)))} – ${fmt.format(new Date(Date.UTC(2000, 0, 1, (hour + 1) % 24)))}`;
}

function delta(current: number, previous: number): { pct: number | null; text: string } {
  if (previous <= 0) return { pct: null, text: "" };
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return { pct, text: `${pct >= 0 ? "▲" : "▼"} ${Math.abs(rounded)}%` };
}

function sectionTitle(title: string) {
  return `<tr><td class="rx-pad" style="padding:26px 28px 10px">
    <p class="rx-muted" style="margin:0;font:700 11px/1.4 ${BODY};letter-spacing:1.4px;text-transform:uppercase;color:${C.muted}">${esc(title)}</p>
  </td></tr>`;
}

function deltaChip(label: string, d: { pct: number | null; text: string }, noCompare: string) {
  if (d.pct === null) {
    return `<span style="display:inline-block;margin:4px 6px 0 0;padding:5px 10px;border-radius:999px;background:rgba(255,248,234,.14);color:${C.onSage};font:600 12px/1.3 ${BODY}">${esc(noCompare)} · ${esc(label)}</span>`;
  }
  const up = d.pct >= 0;
  return `<span style="display:inline-block;margin:4px 6px 0 0;padding:5px 10px;border-radius:999px;background:${up ? "#dff0d8" : C.redSoft};color:${up ? "#24502f" : C.red};font:700 12px/1.3 ${BODY}">${esc(d.text)} <span style="font-weight:500">${esc(label)}</span></span>`;
}

function kpiTile(label: string, value: string, sub: string, tone: "plain" | "good" | "bad" = "plain") {
  const valueColor = tone === "bad" ? C.red : tone === "good" ? C.sage : C.ink;
  return `<td class="rx-tile" width="50%" valign="top" style="padding:6px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.sand};border:1px solid ${C.border};border-radius:14px">
      <tr><td style="padding:14px 16px">
        <p class="rx-muted" style="margin:0 0 6px;font:600 12px/1.3 ${BODY};color:${C.muted}">${esc(label)}</p>
        <p class="rx-ink" style="margin:0;font:800 22px/1.15 ${HEAD};color:${valueColor}">${esc(value)}</p>
        ${sub ? `<p class="rx-muted" style="margin:4px 0 0;font:12px/1.3 ${BODY};color:${C.muted}">${esc(sub)}</p>` : ""}
      </td></tr>
    </table>
  </td>`;
}

function shareBar(pct: number) {
  const w = Math.max(0, Math.min(100, Math.round(pct)));
  if (w === 0) return `<div class="rx-track" style="height:6px;border-radius:3px;background:${C.sand}"></div>`;
  if (w === 100) return `<div style="height:6px;border-radius:3px;background:${C.sage}"></div>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:3px;overflow:hidden"><tr>
    <td width="${w}%" height="6" style="height:6px;background:${C.sage};font-size:0;line-height:0">&nbsp;</td>
    <td height="6" class="rx-track" style="height:6px;background:${C.sand};font-size:0;line-height:0">&nbsp;</td>
  </tr></table>`;
}

const th = (label: string, align: "left" | "right" = "left") =>
  `<th align="${align}" class="rx-muted" style="padding:8px 10px;border-bottom:1px solid ${C.border};font:700 11px/1.3 ${BODY};letter-spacing:.6px;text-transform:uppercase;color:${C.muted}">${esc(label)}</th>`;

const td = (html: string, align: "left" | "right" = "left", extra = "", cls = "") =>
  `<td align="${align}" class="rx-ink rx-row${cls ? ` ${cls}` : ""}" style="padding:9px 10px;border-bottom:1px dashed ${C.border};font:14px/1.4 ${BODY};color:${C.ink};${extra}">${html}</td>`;

function dataTable(head: string, rows: string) {
  return `<tr><td class="rx-pad" style="padding:0 28px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
      <thead><tr>${head}</tr></thead><tbody>${rows}</tbody>
    </table>
  </td></tr>`;
}

export function renderDailySummaryEmail(params: {
  payload: DailySummaryPayload;
  recipients: string[];
  dashboardUrl: string;
  settingsUrl: string;
}): { subject: string; html: string; text: string } {
  const { payload, recipients, dashboardUrl, settingsUrl } = params;
  const { data, meta } = payload;
  const locale: SummaryLocale = meta.locale in COPY ? meta.locale : "en";
  const t = COPY[locale];

  const total = num(data.sales.total);
  const bills = num(data.sales.count);
  const avg = bills > 0 ? total / bills : 0;
  const profit = num(data.items.profit);
  const taxable = num(data.items.taxable);
  const marginPct = taxable > 0 ? `${((profit / taxable) * 100).toFixed(1)}%` : "—";

  const reportEndOfDay = new Date(new Date(`${meta.reportDate}T00:00:00+05:30`).getTime() + 24 * 3600 * 1000);
  const partialDay = new Date(meta.periodEnd).getTime() < reportEndOfDay.getTime() - 60_000;
  const periodNote = partialDay ? t.tillTime(istTime(meta.periodEnd, locale)) : t.fullDay;

  const longDate = istDate(meta.reportDate, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortDate = istDate(meta.reportDate, locale, { day: "numeric", month: "short" });
  const weekday = istDate(meta.reportDate, locale, { weekday: "long" });
  const monthName = istDate(meta.reportDate, locale, { month: "long" });

  const dDay = delta(total, num(data.prev_day.total));
  const dWeek = delta(total, num(data.prev_week.total));

  const subject = t.subject({ store: meta.storeName, amount: formatRupees(total), bills, date: shortDate });
  const preheader = t.preheader({ amount: formatRupees(total), bills, delta: dDay.text ? `${dDay.text} ${t.vsPrevDay}` : "" });

  // --- Payment split
  const modeOrder = ["cash", "upi", "card", "credit"];
  const modes = [...data.modes].sort((a, b) => modeOrder.indexOf(a.mode) - modeOrder.indexOf(b.mode));
  const modeRows = modes
    .map((m) => {
      const share = total > 0 ? (num(m.total) / total) * 100 : 0;
      return `<tr>
        ${td(`<strong>${esc(t.mode[m.mode] ?? m.mode)}</strong>`)}
        ${td(int(m.count), "right")}
        ${td(`<strong>${formatRupees(m.total)}</strong>`, "right")}
        ${td(`${shareBar(share)}<div class="rx-muted" style="margin-top:3px;font:11px/1.2 ${BODY};color:${C.muted}">${Math.round(share)}%</div>`, "left", "width:30%")}
      </tr>`;
    })
    .join("");

  // --- Money in & out
  const counter = num(data.sales.paid);
  const recovered = num(data.collected);
  const moneyRow = (label: string, value: number, opts: { strong?: boolean; tone?: "out" | "in" } = {}) => {
    if (!opts.strong && value === 0) return "";
    const color = opts.tone === "out" ? C.red : opts.strong ? C.sage : C.ink;
    // Plain amounts follow the text colour (rx-ink) so they flip in dark mode.
    const cls = opts.tone === "out" ? "rx-out" : opts.strong ? "rx-good" : "rx-ink";
    const sign = opts.tone === "out" && value > 0 ? "−" : "";
    const bg = opts.strong ? `background:${C.sageSoft};` : "";
    const rowCls = opts.strong ? "rx-hl" : "";
    return `<tr>
      ${td(opts.strong ? `<strong>${esc(label)}</strong>` : esc(label), "left", bg, rowCls)}
      ${td(`<span class="${cls}" style="color:${color};font-weight:${opts.strong ? 800 : 600}">${sign}${formatRupees(value)}</span>`, "right", bg, rowCls)}
    </tr>`;
  };
  const moneyRows = [
    moneyRow(t.collectedCounter, counter),
    moneyRow(t.udhaarRecovered, recovered),
    moneyRow(t.totalReceived, counter + recovered, { strong: true }),
    moneyRow(t.udhaarGiven, num(data.sales.udhaar)),
    moneyRow(t.refunds(num(data.returns.count)), num(data.returns.total), { tone: "out" }),
    moneyRow(t.cancelled(num(data.cancelled.count)), num(data.cancelled.total)),
    moneyRow(t.expenses, num(data.expenses), { tone: "out" }),
    moneyRow(t.discount, num(data.sales.discount)),
    moneyRow(t.gst, num(data.sales.gst)),
  ].join("");

  // --- Top medicines
  const topRows = data.top
    .map(
      (m, i) => `<tr>
        ${td(`<span style="display:inline-block;width:22px;height:22px;border-radius:11px;background:${i === 0 ? C.sage : C.sand};color:${i === 0 ? C.onSage : C.muted};text-align:center;font:800 12px/22px ${BODY};margin-right:8px">${i + 1}</span>${esc(m.name)}`)}
        ${td(`${int(m.qty)}${num(m.free) > 0 ? `<div class="rx-muted" style="font:11px/1.2 ${BODY};color:${C.muted}">${esc(t.freeUnits(num(m.free)))}</div>` : ""}`, "right")}
        ${td(`<strong>${formatRupees(m.amount)}</strong>`, "right")}
      </tr>`,
    )
    .join("");

  // --- Team (only worth a table with 2+ people)
  const teamRows =
    data.team.length > 1
      ? data.team
          .map(
            (m) => `<tr>${td(esc(m.name))}${td(int(m.count), "right")}${td(`<strong>${formatRupees(m.total)}</strong>`, "right")}</tr>`,
          )
          .join("")
      : "";

  // --- Highlights
  const highlightCell = (label: string, value: string, sub: string) => `<tr><td style="padding:0 0 10px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-left:3px solid ${C.sage};background:${C.cream}" class="rx-soft">
      <tr><td style="padding:10px 14px">
        <span class="rx-muted" style="font:600 12px/1.3 ${BODY};color:${C.muted}">${esc(label)}</span><br>
        <span class="rx-ink" style="font:800 16px/1.4 ${HEAD};color:${C.ink}">${esc(value)}</span>
        ${sub ? `<span class="rx-muted" style="font:13px/1.4 ${BODY};color:${C.muted}"> · ${esc(sub)}</span>` : ""}
      </td></tr>
    </table>
  </td></tr>`;
  const highlights = [
    data.peak ? highlightCell(t.busiestHour, hourLabel(num(data.peak.hour), locale), `${int(data.peak.count)} ${t.bills.toLowerCase()} · ${formatRupees(data.peak.total)}`) : "",
    data.biggest ? highlightCell(t.biggestBill, formatRupees(data.biggest.total), [data.biggest.number, data.biggest.customer].filter(Boolean).join(" · ")) : "",
    bills > 0 ? highlightCell(t.customers, int(num(data.customers.unique) + num(data.customers.walk_in)), t.customersLine(num(data.customers.unique), num(data.customers.new), num(data.customers.walk_in))) : "",
  ].join("");

  // --- Needs attention
  const alertBlock = (tone: "amber" | "red", title: string, lines: string[], more: number) => `<tr><td style="padding:0 0 10px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="${tone === "red" ? "rx-red" : "rx-amber"}" style="background:${tone === "red" ? C.redSoft : C.amberSoft};border-radius:12px">
      <tr><td style="padding:12px 16px">
        <p style="margin:0;font:700 14px/1.4 ${BODY};color:${tone === "red" ? C.red : C.amber}">${tone === "red" ? "⛔" : "⚠️"} ${esc(title)}</p>
        ${lines.map((l) => `<p class="rx-ink" style="margin:6px 0 0;font:13px/1.45 ${BODY};color:${C.ink}">${l}</p>`).join("")}
        ${more > 0 ? `<p style="margin:6px 0 0;font:600 12px/1.4 ${BODY};color:${tone === "red" ? C.red : C.amber}">${esc(t.andMore(more))}</p>` : ""}
      </td></tr>
    </table>
  </td></tr>`;
  const lowCount = num(data.low_stock.count);
  const expCount = num(data.expiring.count);
  const expiredCount = num(data.expired_count);
  const attention =
    lowCount + expCount + expiredCount === 0
      ? `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="rx-soft" style="background:${C.sageSoft};border-radius:12px"><tr><td style="padding:12px 16px;font:600 14px/1.45 ${BODY};color:${C.sage}">✅ ${esc(t.allClear)}</td></tr></table></td></tr>`
      : [
          expiredCount > 0 ? alertBlock("red", t.expired(expiredCount), [], 0) : "",
          lowCount > 0
            ? alertBlock(
                "amber",
                t.lowStock(lowCount),
                data.low_stock.items.map((i) => `<strong>${esc(i.name)}</strong> <span class="rx-muted" style="color:${C.muted}">· ${esc(t.left(num(i.qty), num(i.reorder)))}</span>`),
                lowCount - data.low_stock.items.length,
              )
            : "",
          expCount > 0
            ? alertBlock(
                "amber",
                t.expiring(expCount),
                data.expiring.items.map(
                  (i) =>
                    `<strong>${esc(i.name)}</strong> <span class="rx-muted" style="color:${C.muted}">· ${esc(t.expiresOn(istDate(i.expiry, locale, { day: "numeric", month: "short", year: "numeric" }), i.batch))} · ${int(i.qty)}</span>`,
                ),
                expCount - data.expiring.items.length,
              )
            : "",
        ].join("");

  const preheaderPad = "&#847;&zwnj;&nbsp;".repeat(40);
  const year = new Date(`${meta.reportDate}T12:00:00Z`).getUTCFullYear();

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;800&display=swap" rel="stylesheet">
<style>
  @media (max-width: 520px) {
    .rx-pad { padding-left: 16px !important; padding-right: 16px !important; }
    .rx-hero { font-size: 38px !important; }
    .rx-row { font-size: 13px !important; padding-left: 6px !important; padding-right: 6px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .rx-outer { background: #211c14 !important; }
    .rx-wrap { background: #2a2319 !important; box-shadow: none !important; }
    .rx-ink { color: #f3ead9 !important; }
    .rx-muted { color: #b3a488 !important; }
    .rx-row { border-bottom-color: #46392a !important; }
    .rx-tile table, .rx-soft { background: #362d20 !important; border-color: #46392a !important; }
    .rx-amber { background: #3a2e17 !important; }
    .rx-red { background: #3d231a !important; }
    .rx-foot { border-top-color: #46392a !important; }
    .rx-hl { background: #2f4433 !important; }
    .rx-good { color: #9cc7a4 !important; }
    .rx-out { color: #e4664a !important; }
    .rx-track { background: #46392a !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.cream}">${esc(preheader)}${preheaderPad}</div>
<table role="presentation" class="rx-outer" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}">
<tr><td align="center" style="padding:24px 10px">
  <table role="presentation" class="rx-wrap" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};border:1px solid ${C.border};border-radius:20px;overflow:hidden;box-shadow:0 10px 30px rgba(51,41,28,.10)">

    <!-- Header -->
    <tr><td bgcolor="${C.sage}" class="rx-pad" style="background:${C.sage};padding:22px 28px 26px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td valign="middle">
          <span style="display:inline-block;background:${C.onSage};color:${C.sage};border-radius:10px;padding:4px 9px;font:800 15px/1.2 ${HEAD};box-shadow:0 2px 0 ${C.sageDark}">Rx</span>
          <span style="font:800 18px/1.2 ${HEAD};color:${C.onSage};margin-left:6px">RxSync</span>
        </td>
        <td valign="middle" align="right" style="font:600 12px/1.3 ${BODY};color:${C.onSage};opacity:.9">${esc(t.reportTitle)}${meta.isSample ? ` · <span style="background:${C.onSage};color:${C.sage};border-radius:6px;padding:2px 6px;font-weight:800">${esc(t.sample)}</span>` : ""}</td>
      </tr></table>
      <p style="margin:22px 0 2px;font:800 22px/1.25 ${HEAD};color:${C.onSage}">${esc(meta.storeName)}</p>
      <p style="margin:0;font:14px/1.4 ${BODY};color:${C.onSage};opacity:.85">${esc(longDate)} · ${esc(periodNote)}</p>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background:${C.sageDark};border-radius:16px">
        <tr><td style="padding:18px 20px">
          <p style="margin:0;font:700 11px/1.3 ${BODY};letter-spacing:1.4px;text-transform:uppercase;color:${C.onSage};opacity:.8">${esc(t.totalLabel)}</p>
          <p class="rx-hero" style="margin:6px 0 8px;font:800 44px/1.05 ${HEAD};color:${C.onSage};letter-spacing:-.5px">${formatRupees(total)}</p>
          ${bills > 0 ? `${deltaChip(t.vsPrevDay, dDay, t.noCompare)}${deltaChip(t.vsLastWeek(weekday), dWeek, t.noCompare)}` : `<p style="margin:0;font:14px/1.4 ${BODY};color:${C.onSage}">${esc(t.noSales)}</p>`}
        </td></tr>
      </table>
    </td></tr>

    <!-- KPI tiles -->
    <tr><td class="rx-pad" style="padding:20px 22px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          ${kpiTile(t.bills, int(bills), "")}
          ${kpiTile(t.avgBill, formatRupees(avg), "")}
        </tr>
        <tr>
          ${kpiTile(t.grossProfit, formatRupees(profit), t.margin(marginPct), profit < 0 ? "bad" : "good")}
          ${kpiTile(t.itemsSold, int(data.items.units), num(data.items.free_units) > 0 ? t.freeUnits(num(data.items.free_units)) : "")}
        </tr>
      </table>
    </td></tr>

    ${modes.length ? `${sectionTitle(t.payments)}${dataTable(th(t.modeHeader) + th(t.bills, "right") + th(t.amount, "right") + th(t.share), modeRows)}` : ""}

    ${sectionTitle(t.money)}
    ${dataTable(th("") + th(t.amount, "right"), moneyRows)}

    ${data.top.length ? `${sectionTitle(t.topMedicines)}${dataTable(th(t.medicine) + th(t.qty, "right") + th(t.amount, "right"), topRows)}` : ""}

    ${teamRows ? `${sectionTitle(t.team)}${dataTable(th(t.member) + th(t.bills, "right") + th(t.amount, "right"), teamRows)}` : ""}

    ${highlights ? `${sectionTitle(t.highlights)}<tr><td class="rx-pad" style="padding:0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${highlights}</table></td></tr>` : ""}

    ${sectionTitle(t.attention)}
    <tr><td class="rx-pad" style="padding:0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${attention}</table></td></tr>

    <!-- Month so far -->
    <tr><td class="rx-pad" style="padding:16px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="rx-soft" style="background:${C.sand};border:1px dashed ${C.border};border-radius:14px">
        <tr>
          <td style="padding:14px 18px">
            <span class="rx-muted" style="font:600 12px/1.3 ${BODY};color:${C.muted}">📅 ${esc(t.monthSoFar(monthName))}</span><br>
            <span class="rx-ink" style="font:800 20px/1.4 ${HEAD};color:${C.ink}">${formatRupees(data.month.total)}</span>
            <span class="rx-muted" style="font:13px/1.4 ${BODY};color:${C.muted}"> ${esc(t.monthLine(num(data.month.count)))}</span>
          </td>
        </tr>
      </table>
    </td></tr>

    <!-- CTA -->
    <tr><td align="center" class="rx-pad" style="padding:26px 28px 6px">
      <a href="${esc(dashboardUrl)}" style="display:inline-block;background:${C.sage};color:${C.onSage};text-decoration:none;font:700 15px/1 ${BODY};padding:14px 26px;border-radius:12px;border-bottom:3px solid ${C.sageDark}">${esc(t.cta)} →</a>
      <p class="rx-muted" style="margin:14px 0 0;font:12px/1.5 ${BODY};color:${C.muted}">${esc(t.profitNote)}</p>
    </td></tr>

    <!-- Footer -->
    <tr><td class="rx-pad rx-foot rx-muted" style="padding:18px 28px 24px;border-top:1px solid ${C.border};font:12px/1.7 ${BODY};color:${C.muted}">
      ${esc(t.footerWhy(meta.storeName))}<br>
      <a href="${esc(settingsUrl)}" style="color:${C.sage};font-weight:700;text-decoration:none">${esc(t.footerManage)}</a><br>
      ${esc(t.sentTo(recipients.join(", ")))}<br>
      &copy; ${year} RxSync Pharmacy ERP
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `${t.reportTitle} — ${meta.storeName}`,
    `${longDate} (${periodNote})`,
    "",
    `${t.totalLabel}: ${formatRupees(total)}${bills > 0 && dDay.text ? ` (${dDay.text} ${t.vsPrevDay})` : ""}`,
    `${t.bills}: ${int(bills)} · ${t.avgBill}: ${formatRupees(avg)}`,
    `${t.grossProfit}: ${formatRupees(profit)} (${t.margin(marginPct)})`,
    "",
    `${t.payments}:`,
    ...modes.map((m) => `  ${t.mode[m.mode] ?? m.mode}: ${formatRupees(m.total)} (${int(m.count)})`),
    "",
    `${t.totalReceived}: ${formatRupees(counter + recovered)}`,
    `${t.udhaarGiven}: ${formatRupees(data.sales.udhaar)}`,
    "",
    ...(data.top.length ? [`${t.topMedicines}:`, ...data.top.map((m, i) => `  ${i + 1}. ${m.name} — ${int(m.qty)} · ${formatRupees(m.amount)}`), ""] : []),
    `${t.attention}:`,
    ...(lowCount + expCount + expiredCount === 0
      ? [`  ${t.allClear}`]
      : [
          expiredCount ? `  ${t.expired(expiredCount)}` : "",
          lowCount ? `  ${t.lowStock(lowCount)}` : "",
          expCount ? `  ${t.expiring(expCount)}` : "",
        ].filter(Boolean)),
    "",
    `${t.monthSoFar(monthName)}: ${formatRupees(data.month.total)}`,
    "",
    `${t.cta}: ${dashboardUrl}`,
    t.footerManage,
  ].join("\n");

  return { subject, html, text };
}
