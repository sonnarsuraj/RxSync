import { useSyncExternalStore } from 'react';

// Offline Counter text in English / Hindi / Marathi. Plain shop words (see brain.md).
// The choice is shared by every screen of the offline app and remembered on this computer.

export type Lang = 'en' | 'hi' | 'mr';
const LANG_KEY = 'rx_offline_lang';
const listeners = new Set<() => void>();

function readLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'hi' || v === 'mr' || v === 'en') return v;
  } catch {
    // ignore
  }
  return 'en';
}

let current: Lang = readLang();

export function setLang(next: Lang): void {
  current = next;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // ignore
  }
  for (const l of listeners) l();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export const LANGS: [Lang, string][] = [
  ['en', 'English'],
  ['hi', 'हिंदी'],
  ['mr', 'मराठी'],
];

const en = {
  title: 'RxSync — Offline Counter',
  sending: 'Back online — sending {n} bills…',
  allSent: 'All bills sent',
  noInternet: 'No internet — bills are saved on this computer',
  dataUpdated:
    'Data on this computer updated {time} · Bills waiting to send: {n}',
  printer: 'Printer',
  backToWebsite: 'Back to website',
  offlinePin: 'Offline PIN',
  billingAs: 'Billing as {name}',
  switchPerson: 'Switch person',
  lockedTitle: 'Connect to the internet to continue.',
  locked72:
    'This computer has been offline for more than 3 days. Connect once so RxSync can check your account, then billing opens again.',
  lockedAccount:
    'Billing is paused for this account. Connect to the internet and open the website to see why.',
  savedBill:
    'Saved bill {no} · Total ₹{amt}. It will be sent by itself when the internet is back.',
  printReceipt: 'Print receipt',
  searchTitle: 'Search medicines',
  needsInternet:
    'Purchases, reports, accounts, settings and team need internet.',
  searchPlaceholder: 'Medicine name, generic name, or scan the barcode…',
  colMedicine: 'Medicine',
  colPrice: 'Price / GST',
  colStock: 'Stock',
  colBatch: 'Batch (earliest expiry first)',
  add: 'Add',
  noMatch: 'No matching medicines found.',
  outOfStock: 'Out of stock',
  exp: 'Exp',
  counterBill: 'Counter bill',
  emptyBill: 'Add medicines from the left, or scan a barcode, to start a bill.',
  colItem: 'Item',
  colQty: 'Qty',
  colFree: 'Free',
  colRate: 'Rate',
  colAmount: 'Amount',
  max: 'Max {n}',
  onlyLeft: 'Only {n} in stock for {name}.',
  customerLabel: 'Customer (needed for Udhaar)',
  customerPlaceholder: 'Search customer name or phone…',
  noPhone: 'No phone',
  removeCustomer: 'Remove',
  rxLabel: 'Prescription note (needed)',
  rxPlaceholder: 'Doctor / prescription note',
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  udhaar: 'Udhaar',
  discount: 'Bill discount (₹)',
  amountPaid: 'Amount paid (₹)',
  roundCash: 'Round cash total to the nearest rupee',
  subtotalGst: 'Subtotal + GST',
  roundOff: 'Round off',
  total: 'Total',
  saveBill: 'Save bill',
  savingBill: 'Saving bill…',
  waitingTitle: 'Bills waiting to send ({n})',
  colInvoice: 'Bill no.',
  colTime: 'Time',
  colMode: 'Paid by',
  colStatus: 'Status',
  needsAttention:
    'Not saved online: {reason}. The owner can see this on the website.',
  willRetry: 'Will try again',
  waitingInternet: 'Waiting for internet',
  print: 'Print',
  showBill: 'Show bill',
  printerTitle: 'Receipt printer',
  close: 'Close',
  printerLabel: 'Printer',
  systemDialog: 'Ask every time (Windows print box)',
  defaultMark: ' (default)',
  paperSize: 'Paper size',
  thermal: '80 mm thermal',
  a4: 'A4',
  savePrinter: 'Save',
  billCustomer: 'Customer',
  walkIn: 'Walk-in customer',
  billPaidBy: 'Paid by {mode}',
  whoTitle: 'Who is billing?',
  whoSub: 'Choose your name and enter your offline PIN.',
  enterPin: 'PIN',
  unlock: 'Start billing',
  pinTitle: 'Offline PIN for {name}',
  pinText:
    'With a PIN you can bill on this computer when the internet is off, even if nobody is signed in. Bills are saved under your name. Use 4 to 6 digits.',
  newPin: 'New PIN',
  againPin: 'Type the PIN again',
  savePin: 'Save PIN',
  pinMismatch: 'The two PINs are not the same.',
  pinSaved: 'PIN saved. You can now bill here without internet.',
  pinNeedsInternet: 'Connect to the internet to set or change your PIN.',
  appSettings: 'App settings',
  setTitle: 'App settings & updates',
  setVersion: 'RxSync for Windows',
  setVersionNo: 'Version {v}',
  upTitle: 'Updates',
  upAuto:
    'RxSync checks for a new version every 30 minutes and downloads it by itself. You only press Restart.',
  upChecking: 'Checking for a new version…',
  upLatest: 'You have the latest version.',
  upDownloading: 'Downloading version {v}… You can keep billing.',
  upReady: 'Version {v} is ready.',
  upError: 'Could not check for updates. It will try again by itself.',
  upDev: 'Updates work only in the installed app.',
  upCheck: 'Check for updates',
  upInstall: 'Restart and update',
  upLastChecked: 'Last checked {time}',
  upBillsSafe: 'Bills waiting to send are kept safe during the update.',
  whatsNew: "What's new in {v}",
  thisComputer: 'This computer',
  computerNo: 'Computer number',
  dataUpdatedAt: 'Data updated',
  billsWaiting: 'Bills waiting to send',
  internet: 'Internet',
  online: 'Connected',
  offline: 'Not connected',
  released: 'Released {date}',
};

type Dict = typeof en;

const hi: Dict = {
  title: 'RxSync — ऑफ़लाइन काउंटर',
  sending: 'इंटरनेट वापस — {n} बिल भेजे जा रहे हैं…',
  allSent: 'सभी बिल भेज दिए गए',
  noInternet: 'इंटरनेट नहीं — बिल इस कंप्यूटर में सुरक्षित हैं',
  dataUpdated: 'इस कंप्यूटर का डेटा {time} पर अपडेट हुआ · भेजने बाकी बिल: {n}',
  printer: 'प्रिंटर',
  backToWebsite: 'वेबसाइट पर जाएँ',
  offlinePin: 'ऑफ़लाइन PIN',
  billingAs: '{name} बिल बना रहे हैं',
  switchPerson: 'व्यक्ति बदलें',
  lockedTitle: 'आगे बढ़ने के लिए इंटरनेट चालू करें।',
  locked72:
    'यह कंप्यूटर 3 दिन से ज़्यादा ऑफ़लाइन है। एक बार इंटरनेट चालू करें ताकि RxSync आपका खाता जाँच सके, फिर बिलिंग फिर से खुल जाएगी।',
  lockedAccount:
    'इस खाते के लिए बिलिंग रुकी है। इंटरनेट चालू करके वेबसाइट खोलें और कारण देखें।',
  savedBill: 'बिल {no} सेव हुआ · कुल ₹{amt}। इंटरनेट आते ही यह अपने-आप भेजा जाएगा।',
  printReceipt: 'रसीद प्रिंट करें',
  searchTitle: 'दवाई खोजें',
  needsInternet: 'खरीद, रिपोर्ट, हिसाब, सेटिंग और टीम के लिए इंटरनेट चाहिए।',
  searchPlaceholder: 'दवाई का नाम, जेनेरिक नाम, या बारकोड स्कैन करें…',
  colMedicine: 'दवाई',
  colPrice: 'दाम / GST',
  colStock: 'स्टॉक',
  colBatch: 'बैच (पहले ख़त्म होने वाला पहले)',
  add: 'जोड़ें',
  noMatch: 'कोई दवाई नहीं मिली।',
  outOfStock: 'स्टॉक ख़त्म',
  exp: 'एक्सपायरी',
  counterBill: 'काउंटर बिल',
  emptyBill: 'बिल शुरू करने के लिए बाईं ओर से दवाई जोड़ें या बारकोड स्कैन करें।',
  colItem: 'सामान',
  colQty: 'मात्रा',
  colFree: 'फ़्री',
  colRate: 'रेट',
  colAmount: 'रकम',
  max: 'अधिकतम {n}',
  onlyLeft: '{name} का सिर्फ़ {n} स्टॉक में है।',
  customerLabel: 'ग्राहक (उधार के लिए ज़रूरी)',
  customerPlaceholder: 'ग्राहक का नाम या फ़ोन खोजें…',
  noPhone: 'फ़ोन नहीं',
  removeCustomer: 'हटाएँ',
  rxLabel: 'पर्ची नोट (ज़रूरी)',
  rxPlaceholder: 'डॉक्टर / पर्ची नोट',
  cash: 'नकद',
  upi: 'UPI',
  card: 'कार्ड',
  udhaar: 'उधार',
  discount: 'बिल पर छूट (₹)',
  amountPaid: 'मिली रकम (₹)',
  roundCash: 'नकद कुल को पूरे रुपये में करें',
  subtotalGst: 'रकम + GST',
  roundOff: 'राउंड ऑफ़',
  total: 'कुल',
  saveBill: 'बिल सेव करें',
  savingBill: 'बिल सेव हो रहा है…',
  waitingTitle: 'भेजने बाकी बिल ({n})',
  colInvoice: 'बिल नं.',
  colTime: 'समय',
  colMode: 'भुगतान',
  colStatus: 'स्थिति',
  needsAttention: 'ऑनलाइन सेव नहीं हुआ: {reason}। मालिक इसे वेबसाइट पर देख सकते हैं।',
  willRetry: 'फिर से कोशिश होगी',
  waitingInternet: 'इंटरनेट का इंतज़ार',
  print: 'प्रिंट',
  showBill: 'बिल देखें',
  printerTitle: 'रसीद प्रिंटर',
  close: 'बंद करें',
  printerLabel: 'प्रिंटर',
  systemDialog: 'हर बार पूछें (Windows प्रिंट बॉक्स)',
  defaultMark: ' (डिफ़ॉल्ट)',
  paperSize: 'काग़ज़ का साइज़',
  thermal: '80 mm थर्मल',
  a4: 'A4',
  savePrinter: 'सेव करें',
  billCustomer: 'ग्राहक',
  walkIn: 'काउंटर ग्राहक',
  billPaidBy: 'भुगतान: {mode}',
  whoTitle: 'बिल कौन बना रहा है?',
  whoSub: 'अपना नाम चुनें और ऑफ़लाइन PIN डालें।',
  enterPin: 'PIN',
  unlock: 'बिलिंग शुरू करें',
  pinTitle: '{name} का ऑफ़लाइन PIN',
  pinText:
    'PIN से आप इंटरनेट बंद होने पर भी इस कंप्यूटर पर बिल बना सकते हैं, भले कोई लॉगिन न हो। बिल आपके नाम से सेव होंगे। 4 से 6 अंक रखें।',
  newPin: 'नया PIN',
  againPin: 'PIN फिर से लिखें',
  savePin: 'PIN सेव करें',
  pinMismatch: 'दोनों PIN एक जैसे नहीं हैं।',
  pinSaved: 'PIN सेव हो गया। अब बिना इंटरनेट यहाँ बिल बना सकते हैं।',
  pinNeedsInternet: 'PIN बनाने या बदलने के लिए इंटरनेट चालू करें।',
  appSettings: 'ऐप सेटिंग',
  setTitle: 'ऐप सेटिंग और अपडेट',
  setVersion: 'Windows के लिए RxSync',
  setVersionNo: 'वर्ज़न {v}',
  upTitle: 'अपडेट',
  upAuto:
    'RxSync हर 30 मिनट में नया वर्ज़न देखता है और अपने-आप डाउनलोड करता है। आपको सिर्फ़ रीस्टार्ट दबाना है।',
  upChecking: 'नया वर्ज़न देखा जा रहा है…',
  upLatest: 'आपके पास सबसे नया वर्ज़न है।',
  upDownloading: 'वर्ज़न {v} डाउनलोड हो रहा है… आप बिलिंग जारी रख सकते हैं।',
  upReady: 'वर्ज़न {v} तैयार है।',
  upError: 'अपडेट नहीं देख पाए। यह अपने-आप फिर कोशिश करेगा।',
  upDev: 'अपडेट सिर्फ़ इंस्टॉल किए गए ऐप में काम करते हैं।',
  upCheck: 'अपडेट देखें',
  upInstall: 'रीस्टार्ट करके अपडेट करें',
  upLastChecked: 'आख़िरी बार देखा {time}',
  upBillsSafe: 'भेजने बाकी बिल अपडेट के दौरान सुरक्षित रहते हैं।',
  whatsNew: '{v} में नया क्या है',
  thisComputer: 'यह कंप्यूटर',
  computerNo: 'कंप्यूटर नंबर',
  dataUpdatedAt: 'डेटा अपडेट हुआ',
  billsWaiting: 'भेजने बाकी बिल',
  internet: 'इंटरनेट',
  online: 'जुड़ा है',
  offline: 'नहीं जुड़ा',
  released: '{date} को आया',
};

const mr: Dict = {
  title: 'RxSync — ऑफलाइन काउंटर',
  sending: 'इंटरनेट परत — {n} बिलं पाठवली जात आहेत…',
  allSent: 'सगळी बिलं पाठवली',
  noInternet: 'इंटरनेट नाही — बिलं या कॉम्प्युटरमध्ये सुरक्षित आहेत',
  dataUpdated: 'या कॉम्प्युटरचा डेटा {time} ला अपडेट झाला · पाठवायची बाकी बिलं: {n}',
  printer: 'प्रिंटर',
  backToWebsite: 'वेबसाइटवर जा',
  offlinePin: 'ऑफलाइन PIN',
  billingAs: '{name} बिल बनवत आहेत',
  switchPerson: 'व्यक्ती बदला',
  lockedTitle: 'पुढे जाण्यासाठी इंटरनेट चालू करा.',
  locked72:
    'हा कॉम्प्युटर 3 दिवसांपेक्षा जास्त ऑफलाइन आहे. एकदा इंटरनेट चालू करा म्हणजे RxSync तुमचं खातं तपासेल, मग बिलिंग परत सुरू होईल.',
  lockedAccount:
    'या खात्यासाठी बिलिंग थांबलं आहे. इंटरनेट चालू करून वेबसाइट उघडा आणि कारण पाहा.',
  savedBill: 'बिल {no} सेव्ह झालं · एकूण ₹{amt}. इंटरनेट आलं की ते आपोआप पाठवलं जाईल.',
  printReceipt: 'पावती प्रिंट करा',
  searchTitle: 'औषध शोधा',
  needsInternet: 'खरेदी, रिपोर्ट, हिशोब, सेटिंग आणि टीमसाठी इंटरनेट लागतं.',
  searchPlaceholder: 'औषधाचं नाव, जेनेरिक नाव, किंवा बारकोड स्कॅन करा…',
  colMedicine: 'औषध',
  colPrice: 'किंमत / GST',
  colStock: 'स्टॉक',
  colBatch: 'बॅच (आधी संपणारी आधी)',
  add: 'जोडा',
  noMatch: 'कोणतंही औषध सापडलं नाही.',
  outOfStock: 'स्टॉक संपला',
  exp: 'एक्सपायरी',
  counterBill: 'काउंटर बिल',
  emptyBill: 'बिल सुरू करण्यासाठी डावीकडून औषध जोडा किंवा बारकोड स्कॅन करा.',
  colItem: 'वस्तू',
  colQty: 'संख्या',
  colFree: 'फ्री',
  colRate: 'दर',
  colAmount: 'रक्कम',
  max: 'जास्तीत जास्त {n}',
  onlyLeft: '{name} चा फक्त {n} स्टॉक आहे.',
  customerLabel: 'ग्राहक (उधारीसाठी आवश्यक)',
  customerPlaceholder: 'ग्राहकाचं नाव किंवा फोन शोधा…',
  noPhone: 'फोन नाही',
  removeCustomer: 'काढा',
  rxLabel: 'प्रिस्क्रिप्शन नोट (आवश्यक)',
  rxPlaceholder: 'डॉक्टर / प्रिस्क्रिप्शन नोट',
  cash: 'रोख',
  upi: 'UPI',
  card: 'कार्ड',
  udhaar: 'उधार',
  discount: 'बिलावर सूट (₹)',
  amountPaid: 'मिळालेली रक्कम (₹)',
  roundCash: 'रोख एकूण पूर्ण रुपयात करा',
  subtotalGst: 'रक्कम + GST',
  roundOff: 'राउंड ऑफ',
  total: 'एकूण',
  saveBill: 'बिल सेव्ह करा',
  savingBill: 'बिल सेव्ह होत आहे…',
  waitingTitle: 'पाठवायची बाकी बिलं ({n})',
  colInvoice: 'बिल नं.',
  colTime: 'वेळ',
  colMode: 'पेमेंट',
  colStatus: 'स्थिती',
  needsAttention: 'ऑनलाइन सेव्ह झालं नाही: {reason}. मालक हे वेबसाइटवर पाहू शकतात.',
  willRetry: 'पुन्हा प्रयत्न होईल',
  waitingInternet: 'इंटरनेटची वाट',
  print: 'प्रिंट',
  showBill: 'बिल पाहा',
  printerTitle: 'पावती प्रिंटर',
  close: 'बंद करा',
  printerLabel: 'प्रिंटर',
  systemDialog: 'प्रत्येक वेळी विचारा (Windows प्रिंट बॉक्स)',
  defaultMark: ' (डिफॉल्ट)',
  paperSize: 'कागदाचा आकार',
  thermal: '80 mm थर्मल',
  a4: 'A4',
  savePrinter: 'सेव्ह करा',
  billCustomer: 'ग्राहक',
  walkIn: 'काउंटर ग्राहक',
  billPaidBy: 'पेमेंट: {mode}',
  whoTitle: 'बिल कोण बनवत आहे?',
  whoSub: 'तुमचं नाव निवडा आणि ऑफलाइन PIN टाका.',
  enterPin: 'PIN',
  unlock: 'बिलिंग सुरू करा',
  pinTitle: '{name} चा ऑफलाइन PIN',
  pinText:
    'PIN मुळे इंटरनेट बंद असतानाही या कॉम्प्युटरवर बिल बनवता येतं, कोणी लॉगिन नसलं तरी. बिलं तुमच्या नावाने सेव्ह होतात. 4 ते 6 अंक ठेवा.',
  newPin: 'नवीन PIN',
  againPin: 'PIN पुन्हा लिहा',
  savePin: 'PIN सेव्ह करा',
  pinMismatch: 'दोन्ही PIN सारखे नाहीत.',
  pinSaved: 'PIN सेव्ह झाला. आता इंटरनेटशिवाय इथे बिल बनवता येईल.',
  pinNeedsInternet: 'PIN बनवण्यासाठी किंवा बदलण्यासाठी इंटरनेट चालू करा.',
  appSettings: 'ॲप सेटिंग',
  setTitle: 'ॲप सेटिंग आणि अपडेट',
  setVersion: 'Windows साठी RxSync',
  setVersionNo: 'आवृत्ती {v}',
  upTitle: 'अपडेट',
  upAuto:
    'RxSync दर 30 मिनिटांनी नवीन आवृत्ती तपासतं आणि आपोआप डाउनलोड करतं. तुम्हाला फक्त रीस्टार्ट दाबायचं आहे.',
  upChecking: 'नवीन आवृत्ती तपासत आहे…',
  upLatest: 'तुमच्याकडे सगळ्यात नवीन आवृत्ती आहे.',
  upDownloading: 'आवृत्ती {v} डाउनलोड होत आहे… तुम्ही बिलिंग चालू ठेवू शकता.',
  upReady: 'आवृत्ती {v} तयार आहे.',
  upError: 'अपडेट तपासता आलं नाही. ते आपोआप पुन्हा प्रयत्न करेल.',
  upDev: 'अपडेट फक्त इंस्टॉल केलेल्या ॲपमध्ये चालतात.',
  upCheck: 'अपडेट तपासा',
  upInstall: 'रीस्टार्ट करून अपडेट करा',
  upLastChecked: 'शेवटचं तपासलं {time}',
  upBillsSafe: 'पाठवायची बाकी बिलं अपडेटदरम्यान सुरक्षित राहतात.',
  whatsNew: '{v} मध्ये नवीन काय',
  thisComputer: 'हा कॉम्प्युटर',
  computerNo: 'कॉम्प्युटर नंबर',
  dataUpdatedAt: 'डेटा अपडेट झाला',
  billsWaiting: 'पाठवायची बाकी बिलं',
  internet: 'इंटरनेट',
  online: 'जोडलेलं आहे',
  offline: 'जोडलेलं नाही',
  released: '{date} ला आली',
};

const DICTS: Record<Lang, Dict> = { en, hi, mr };
export type TKey = keyof Dict;

export function useT(): (
  key: TKey,
  vars?: Record<string, string | number>,
) => string {
  const lang = useLang();
  return (key, vars) => {
    let text = DICTS[lang][key] ?? en[key];
    if (vars)
      for (const [k, v] of Object.entries(vars))
        text = text.split(`{${k}}`).join(String(v));
    return text;
  };
}

// Messages that come from the computer's billing code (English) → the chosen language.
const ERRORS: { re: RegExp; hi: string; mr: string }[] = [
  {
    re: /^Open RxSync once with internet to get started\.$/,
    hi: 'शुरू करने के लिए RxSync एक बार इंटरनेट के साथ खोलें।',
    mr: 'सुरुवात करण्यासाठी RxSync एकदा इंटरनेटसह उघडा.',
  },
  {
    re: /^Connect to the internet to continue\.$/,
    hi: 'आगे बढ़ने के लिए इंटरनेट चालू करें।',
    mr: 'पुढे जाण्यासाठी इंटरनेट चालू करा.',
  },
  {
    re: /^Add at least one medicine to the bill\.$/,
    hi: 'बिल में कम से कम एक दवाई जोड़ें।',
    mr: 'बिलात किमान एक औषध जोडा.',
  },
  {
    re: /^Select a customer for Udhaar/,
    hi: 'उधार के लिए ग्राहक चुनें।',
    mr: 'उधारीसाठी ग्राहक निवडा.',
  },
  {
    re: /^Choose who is billing and enter the PIN first\.$/,
    hi: 'पहले चुनें कि बिल कौन बना रहा है और PIN डालें।',
    mr: 'आधी बिल कोण बनवत आहे ते निवडा आणि PIN टाका.',
  },
  {
    re: /^Connect to the internet to set your PIN\.$/,
    hi: 'PIN बनाने के लिए इंटरनेट चालू करें।',
    mr: 'PIN बनवण्यासाठी इंटरनेट चालू करा.',
  },
  {
    re: /PIN must be 4 to 6 digits/,
    hi: 'PIN 4 से 6 अंकों का होना चाहिए।',
    mr: 'PIN 4 ते 6 अंकांचा असावा.',
  },
  {
    re: /^Wrong PIN\. (\d+) tries left\.$/,
    hi: 'गलत PIN। $1 कोशिश बाकी।',
    mr: 'चुकीचा PIN. $1 प्रयत्न बाकी.',
  },
  {
    re: /^Too many wrong tries\. Try again in (\d+) min\.$/,
    hi: 'बहुत बार गलत PIN। $1 मिनट बाद कोशिश करें।',
    mr: 'खूप वेळा चुकीचा PIN. $1 मिनिटांनी पुन्हा प्रयत्न करा.',
  },
  {
    re: /credit limit \(₹([\d.]+)\) would be exceeded/,
    hi: 'ग्राहक की उधार सीमा (₹$1) पार हो जाएगी।',
    mr: 'ग्राहकाची उधार मर्यादा (₹$1) ओलांडली जाईल.',
  },
  {
    re: /^(.+): Rate cannot exceed MRP \(₹([\d.]+)\)\.$/,
    hi: '$1: रेट MRP (₹$2) से ज़्यादा नहीं हो सकता।',
    mr: '$1: दर MRP (₹$2) पेक्षा जास्त असू शकत नाही.',
  },
  {
    re: /^(.+): Staff cannot sell below purchase cost\.$/,
    hi: '$1: स्टाफ़ ख़रीद दाम से कम में नहीं बेच सकता।',
    mr: '$1: स्टाफ खरेदी किमतीपेक्षा कमी दरात विकू शकत नाही.',
  },
  {
    re: /^(.+): Rate must be greater than zero\.$/,
    hi: '$1: रेट शून्य से ज़्यादा होना चाहिए।',
    mr: '$1: दर शून्यापेक्षा जास्त असावा.',
  },
  {
    re: /prescription/i,
    hi: 'पर्ची वाली दवाई के लिए पर्ची नोट ज़रूरी है।',
    mr: 'प्रिस्क्रिप्शनच्या औषधासाठी नोट आवश्यक आहे.',
  },
];

export function useErrorText(): (message: string) => string {
  const lang = useLang();
  return (message) => {
    // Main-process errors arrive as "Error invoking remote method '…': Error: <message>".
    const clean = message.replace(
      /^Error invoking remote method '[^']+': (?:\w*Error: )?/,
      '',
    );
    if (lang === 'en') return clean;
    for (const e of ERRORS) {
      const m = clean.match(e.re);
      if (m)
        return (lang === 'hi' ? e.hi : e.mr).replace(
          /\$(\d)/g,
          (_, i) => m[Number(i)] ?? '',
        );
    }
    return clean;
  };
}
