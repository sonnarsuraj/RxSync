// Offline "Counter Copilot": turns a typed or spoken message into an intent with plain
// keyword rules — no AI model, no API key, no per-message cost. The widget
// (components/chat-widget.tsx) maps each data intent onto the read-only server actions in
// lib/actions/chat-quick-data.ts and each text intent onto the canned replies below.
// Pure module (no server or browser imports) so `npm run test:chat-offline` can run it.

import { cell, type SalesPeriod } from "@/lib/chat-answers";

export type NavTarget = { href: string; label: string };

export type OfflineIntent =
  | { kind: "greeting" }
  | { kind: "thanks" }
  | { kind: "help"; miss?: boolean }
  | { kind: "pageInfo" }
  | { kind: "salesPeriod"; period: SalesPeriod }
  | { kind: "paymentSplit" }
  | { kind: "medicineBatches"; query: string }
  | { kind: "customerBills"; query: string }
  | { kind: "lowStock" }
  | { kind: "expiring" }
  | { kind: "todaySales" }
  | { kind: "topSelling" }
  | { kind: "supplierPayables"; query?: string }
  | { kind: "customerDues" }
  | { kind: "customerBalance"; query: string }
  | { kind: "medicineStock"; query: string }
  | { kind: "invoice"; id?: string }
  | { kind: "navigate"; target: NavTarget }
  | { kind: "howTo"; topic: HowToTopic }
  | { kind: "unknown"; query: string };

export type HowToTopic = keyof typeof HOW_TO;

const PAGES: { keys: string[]; href: string; label: string }[] = [
  { keys: ["new purchase", "add purchase", "purchase entry"], href: "/dashboard/purchases/new", label: "New purchase" },
  { keys: ["opening stock"], href: "/dashboard/inventory/opening-stock", label: "Opening stock" },
  { keys: ["stock count", "stock take", "physical stock"], href: "/dashboard/inventory/stock-count", label: "Stock count" },
  { keys: ["daily collection", "collection"], href: "/dashboard/daily-collection", label: "Daily collection" },
  { keys: ["gross profit", "profit"], href: "/dashboard/gross-profit", label: "Gross profit" },
  { keys: ["cash book"], href: "/dashboard/accounts/cash-book", label: "Cash book" },
  { keys: ["cheque", "cheques"], href: "/dashboard/accounts/cheques", label: "Cheques" },
  { keys: ["gst export", "gst working", "gstr", "gstr1", "gstr-1"], href: "/dashboard/reports", label: "Reports (GST tab)" },
  { keys: ["payables", "supplier dues"], href: "/dashboard/accounts/payables", label: "Payables" },
  { keys: ["billing", "pos", "new bill", "bill"], href: "/dashboard/billing", label: "Billing" },
  { keys: ["inventory", "stock", "medicines"], href: "/dashboard/inventory", label: "Inventory" },
  { keys: ["purchases", "purchase"], href: "/dashboard/purchases", label: "Purchases" },
  { keys: ["orders", "order", "shortbook", "reorder", "purchase order"], href: "/dashboard/orders", label: "Orders" },
  { keys: ["customers", "customer"], href: "/dashboard/customers", label: "Customers" },
  { keys: ["suppliers", "supplier", "distributor"], href: "/dashboard/suppliers", label: "Suppliers" },
  { keys: ["outstanding", "udhaar", "udhar"], href: "/dashboard/outstanding", label: "Outstanding" },
  { keys: ["ledger"], href: "/dashboard/ledger", label: "Ledger" },
  { keys: ["expenses", "expense", "kharcha"], href: "/dashboard/expenses", label: "Expenses" },
  { keys: ["reports", "report"], href: "/dashboard/reports", label: "Reports" },
  { keys: ["accounts"], href: "/dashboard/accounts/cash-book", label: "Accounts" },
  { keys: ["refills", "refill"], href: "/dashboard/refills", label: "Refill reminders" },
  { keys: ["digest", "daily digest"], href: "/dashboard/digest", label: "Daily digest" },
  { keys: ["insights"], href: "/dashboard/insights/margins", label: "Insights" },
  { keys: ["compliance", "schedule h", "narcotics"], href: "/dashboard/compliance/schedule-register", label: "Compliance" },
  { keys: ["backup"], href: "/dashboard/backup", label: "Backup" },
  { keys: ["settings", "setting"], href: "/dashboard/settings", label: "Settings" },
  { keys: ["activity", "audit"], href: "/dashboard/activity", label: "Activity log" },
  { keys: ["feedback", "support"], href: "/dashboard/feedback", label: "Feedback" },
  { keys: ["dashboard", "home"], href: "/dashboard", label: "Dashboard" },
];

export const HOW_TO = {
  billing: {
    keys: ["बिल", "बिक्री", "विक्री", "bill", "billing", "sale", "sell", "invoice"],
    text:
      "**Making a bill**\n\n" +
      "1. Open [Billing](/dashboard/billing).\n" +
      "2. Search or scan the medicine (**Alt + N** focuses search). Batches are picked earliest-expiry first.\n" +
      "3. Pick the customer (**Alt + C**) if it's udhaar or you want it on their history.\n" +
      "4. Choose Cash / UPI / Card / Credit and save. You can print or share the invoice on WhatsApp.\n\n" +
      "Need to park a bill? **Alt + H** holds it.",
  },
  saleReturn: {
    keys: ["रिटर्न", "वापस", "वापसी", "परत", "return", "refund", "credit note", "sale return"],
    text:
      "**Customer return (credit note)**\n\n" +
      "Open the bill (search it in [Reports](/dashboard/reports) or type `/invoice INV-…` here), then use **Return**. " +
      "Pick the lines and quantities; stock goes back and the refund respects any bill discount.\n\n" +
      "For returning stock **to a supplier**, open the purchase in [Purchases](/dashboard/purchases) and use **Return**.",
  },
  cancelBill: {
    keys: ["cancel", "delete", "void", "remove bill", "wrong bill", "galat bill", "बिल रद्द", "बिल डिलीट"],
    text:
      "**Cancelling a bill**\n\n" +
      "Bills are never deleted, they're cancelled. Open the invoice (type `/invoice INV-…` here) and use **Cancel Bill**, with a reason. " +
      "The stock goes back and the customer's udhaar entries for that bill are reversed. The bill stays on record, marked Cancelled.\n\n" +
      "Only an **owner or pharmacist** can cancel, and only a bill with nothing returned yet. For a partly returned bill, use **Return** on the remaining items. " +
      "To fix a mistake without cancelling, use **Edit** on the invoice.",
  },
  editBill: {
    keys: ["बिल बदल", "बिल एडिट", "edit bill", "change bill", "modify bill", "cancel bill", "edit invoice", "edit sale"],
    text:
      "**Editing a bill**\n\n" +
      "Open the invoice and use **Edit**. Stock, GST and the customer's udhaar are recalculated automatically. " +
      "Every change is kept in the [Activity log](/dashboard/activity).",
  },
  purchase: {
    keys: ["खरीद", "खरेदी", "परचेस", "purchase", "stock entry", "inward", "add stock", "buy"],
    text:
      "**Entering a purchase**\n\n" +
      "1. Open [New purchase](/dashboard/purchases/new).\n" +
      "2. Pick the supplier and enter the bill number and date.\n" +
      "3. Add each medicine with batch, expiry, quantity, free quantity, rate and GST.\n" +
      "4. Save. Stock goes up and the supplier's payable is updated.",
  },
  addMedicine: {
    keys: ["नई दवा", "नवीन औषध", "add medicine", "new medicine", "create medicine", "add item", "new item", "add product"],
    text:
      "**Adding a medicine**\n\n" +
      "Go to [Inventory](/dashboard/inventory) and use **Add medicine**. Set name, HSN, GST, unit and reorder level. " +
      "Stock is added through a [purchase](/dashboard/purchases/new) or [opening stock](/dashboard/inventory/opening-stock).",
  },
  customer: {
    keys: ["ग्राहक", "customer", "patient"],
    text:
      "**Customers**\n\n" +
      "Add or edit customers in [Customers](/dashboard/customers). You can also create one right from billing. " +
      "Bulk upload: [Import customers](/dashboard/customers/import). Old dues: [Opening balances](/dashboard/customers/opening-balances).",
  },
  collectUdhaar: {
    keys: ["उधार", "उधारी", "वसूली", "udhaar", "udhar", "collect", "payment received", "receive payment", "dues", "credit"],
    text:
      "**Collecting udhaar**\n\n" +
      "Open the customer from [Outstanding](/dashboard/outstanding) and use **Receive payment**. " +
      "The balance updates instantly and you can share a receipt on WhatsApp. Type `/udhaar` here to see who owes the most.",
  },
  supplier: {
    keys: ["सप्लायर", "supplier", "distributor", "vendor", "pay supplier"],
    text:
      "**Suppliers**\n\n" +
      "Add suppliers in [Suppliers](/dashboard/suppliers). Record a payment from the supplier's page; " +
      "what you owe is in [Payables](/dashboard/accounts/payables). Type `/supplier` here for a quick list.",
  },
  expiry: {
    keys: ["एक्सपायरी", "expiry", "expired", "expiring"],
    text:
      "**Handling expiry**\n\n" +
      "Expired batches can't be billed. Type `/expiring` here for what expires in 30 days. " +
      "Return near-expiry stock to the supplier from the purchase (**Return**), or mark it in [Disposal](/dashboard/compliance/disposal). " +
      "Markdown ideas: [Expiry markdown](/dashboard/insights/expiry-markdown).",
  },
  stockAdjust: {
    keys: ["adjust", "adjustment", "damage", "breakage", "wrong stock", "correct stock", "stock count"],
    text:
      "**Correcting stock**\n\n" +
      "Use [Stock count](/dashboard/inventory/stock-count) to enter the physical count, or adjust a single batch from the medicine's page in " +
      "[Inventory](/dashboard/inventory). Every adjustment is logged with a reason.",
  },
  gst: {
    keys: ["जीएसटी", "gst", "gstr", "return file", "tax"],
    text:
      "**GST**\n\n" +
      "Download the GSTR-1 workbook from [Reports](/dashboard/reports) (GST tab) and load it into the GST offline tool. " +
      "The working paper with registers and rate-wise totals is in [Accounts > GST](/dashboard/accounts/gst-export). " +
      "Make sure your store GSTIN is set in [Settings](/dashboard/settings).",
  },
  print: {
    keys: ["प्रिंट", "print", "printer", "receipt", "thermal", "pdf", "whatsapp", "share"],
    text:
      "**Printing and sharing**\n\n" +
      "After saving a bill you can print A4 or a thermal receipt, download a PDF, or share on WhatsApp. " +
      "Print format and store details are in [Settings](/dashboard/settings).",
  },
  barcode: {
    keys: ["barcode", "scan", "scanner"],
    text:
      "**Barcodes**\n\n" +
      "A USB scanner works in billing search like a keyboard. On a phone, tap the scan icon in billing. " +
      "Print shelf labels from [Inventory > Labels](/dashboard/inventory/labels).",
  },
  team: {
    keys: ["staff", "team", "employee", "user", "login", "password"],
    text:
      "**Team and logins**\n\n" +
      "The owner adds staff and sets their role in [Settings](/dashboard/settings). Deactivating a member signs them out everywhere. " +
      "Forgot your password? Use **Forgot password** on the login page.",
  },
  backup: {
    keys: ["बैकअप", "backup", "export", "download data", "excel"],
    text:
      "**Backup**\n\n" +
      "Download a full Excel backup from [Backup](/dashboard/backup). Most lists also have their own export button.",
  },
  import: {
    keys: ["import", "upload", "migrate", "marg", "bulk"],
    text:
      "**Importing data**\n\n" +
      "Upload spreadsheets for [customers](/dashboard/customers/import), [suppliers](/dashboard/suppliers/import) and " +
      "[opening stock](/dashboard/inventory/opening-stock). Columns are matched automatically and an import can be undone.",
  },
} as const satisfies Record<string, { keys: readonly string[]; text: string }>;

// Order matters: more specific topics first ("edit bill" before "bill", "add medicine" before "purchase").
const HOW_TO_ORDER: HowToTopic[] = [
  "gst",
  "cancelBill",
  "editBill",
  "saleReturn",
  "addMedicine",
  "collectUdhaar",
  "stockAdjust",
  "expiry",
  "print",
  "barcode",
  "import",
  "backup",
  "team",
  "purchase",
  "supplier",
  "customer",
  "billing",
];

const FILLER = new Set([
  "please", "pls", "plz", "show", "me", "tell", "give", "get", "check", "find", "search", "list", "what", "whats", "what's",
  "is", "are", "the", "an", "of", "for", "to", "in", "on", "my", "our", "we", "i", "do", "does", "have", "has",
  "can", "you", "how", "much", "many", "current", "all", "any", "about", "with", "kya", "hai", "he", "kitna", "kitni",
  "batao", "dikhao", "bata", "do", "ka", "ki", "ke", "ko", "kaun", "sa", "se", "aahe", "kiti", "sang", "dakhva",
  // Devanagari (Hindi / Marathi voice input arrives in script, not romanised)
  "क्या", "है", "हैं", "का", "की", "के", "को", "कितना", "कितनी", "कितने", "दिखाओ", "बताओ", "बता", "मेरा", "मेरी", "में", "से",
  "आहे", "किती", "दाखवा", "सांगा", "माझा", "माझी", "चा", "ची", "चे", "कोण", "कौन", "कृपया",
]);

function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[?!.,;:'"“”‘’()।॥]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text: string, phrases: readonly string[]): boolean {
  return phrases.some((p) => (p.includes(" ") ? text.includes(p) : new RegExp(`(^|\\s)${escapeRe(p)}(\\s|$)`).test(text)));
}

function hasPrefix(text: string, stems: readonly string[]): boolean {
  return text.split(" ").some((w) => stems.some((s) => w.startsWith(s)));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** What's left of the message once the intent keywords and filler words are removed — the name being searched. */
function remainder(text: string, keywords: readonly string[]): string {
  let t = ` ${text} `;
  for (const k of [...keywords].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`\\s${escapeRe(k)}(?=\\s)`, "g"), " ");
  }
  return t
    .split(" ")
    .filter((w) => w && !FILLER.has(w))
    .join(" ")
    .trim();
}

function findPage(text: string): NavTarget | null {
  for (const page of PAGES) {
    if (hasAny(text, page.keys)) return { href: page.href, label: page.label };
  }
  return null;
}

const GREETINGS = ["नमस्ते", "नमस्कार", "राम राम", "हेलो", "हाय", "hi", "hii", "hiii", "hello", "helo", "hey", "namaste", "namaskar", "hola", "yo", "good morning", "good afternoon", "good evening", "gm", "ram ram"];
const THANKS = ["धन्यवाद", "शुक्रिया", "ठीक है", "ओके", "thanks", "thank you", "thankyou", "thx", "ty", "dhanyavad", "dhanyawad", "shukriya", "ok", "okay", "ok thanks", "great", "nice", "cool", "👍"];
const STOCK_WORDS = ["स्टॉक", "उपलब्ध", "मिलेगा", "मिळेल", "stock", "available", "availability", "quantity", "qty", "in stock", "hai kya", "milega", "units", "left"];
const UDHAAR_WORDS = ["उधार", "उधारी", "बाकी", "बकाया", "थकबाकी", "बैलेंस", "बॅलन्स", "udhaar", "udhar", "udhari", "outstanding", "dues", "due", "khata", "baki", "baaki", "balance", "credit", "owes", "owe"];
const SUPPLIER_WORDS = ["सप्लायर", "वितरक", "डिस्ट्रीब्यूटर", "supplier", "suppliers", "vendor", "vendors", "distributor", "distributors", "agency", "payable", "payables"];

// Words that can land where a customer or medicine name is expected but are never one.
const NOT_A_NAME = new Set([
  "today", "todays", "aaj", "आज", "this", "that", "yesterday", "kal", "कल", "इस", "यह", "ये", "हे", "all", "my", "our",
  "purchase", "purchases", "sale", "sales", "stock", "supplier", "suppliers", "payment", "payments", "store", "shop",
  "order", "orders", "customer", "customers", "medicine", "medicines", "bill", "bills", "invoice", "invoices", "gst",
  "account", "accounts", "bank", "profile", "login", "week", "month", "monthly", "weekly",
]);
const NOT_A_MEDICINE = new Set(["near", "short", "all", "upcoming", "check", "tax", "interest", "selling", "purchase rate"]);

export function parseOfflineIntent(raw: string): OfflineIntent {
  const text = normalize(raw);
  if (!text) return { kind: "help" };
  const words = text.split(" ");

  // ---- Slash commands (exact, typed from the / menu) ----
  if (text.startsWith("/")) {
    const [cmd, ...rest] = text.split(" ");
    const arg = rest.join(" ").trim();
    switch (cmd) {
      case "/help":
        return { kind: "help" };
      case "/today":
      case "/sales":
        return { kind: "todaySales" };
      case "/yesterday":
        return { kind: "salesPeriod", period: "yesterday" };
      case "/week":
        return { kind: "salesPeriod", period: "week" };
      case "/month":
        return { kind: "salesPeriod", period: "month" };
      case "/cash":
      case "/payments":
        return { kind: "paymentSplit" };
      case "/batches":
      case "/batch":
        return arg ? { kind: "medicineBatches", query: arg } : { kind: "help" };
      case "/bills":
        return arg ? { kind: "customerBills", query: arg } : { kind: "help" };
      case "/expiring":
      case "/expiry":
        return { kind: "expiring" };
      case "/top":
        return { kind: "topSelling" };
      case "/low":
        return { kind: "lowStock" };
      case "/stock":
        return !arg || arg === "low" ? { kind: "lowStock" } : { kind: "medicineStock", query: arg };
      case "/udhaar":
      case "/udhar":
        return arg ? { kind: "customerBalance", query: arg } : { kind: "customerDues" };
      case "/supplier":
      case "/suppliers":
        return { kind: "supplierPayables", query: arg || undefined };
      case "/invoice":
      case "/bill":
        return { kind: "invoice", id: arg || undefined };
      case "/page":
        return { kind: "pageInfo" };
    }
    return { kind: "help" };
  }

  // ---- Small talk ("hi, today sales" answers the question, a bare "hi" greets) ----
  for (const [list, kind] of [[GREETINGS, "greeting"], [THANKS, "thanks"]] as const) {
    const lead = list.find((g) => text === g || text.startsWith(`${g} `));
    if (!lead) continue;
    const rest = text.slice(lead.length).trim();
    if (!rest) return { kind };
    const inner = parseOfflineIntent(rest);
    return inner.kind === "unknown" ? { kind } : inner;
  }
  const HELP_WORDS = ["मदद", "मदत", "help", "madad", "commands", "menu", "what can you do", "what do you do", "who are you", "shortcuts", "tips", "features"];
  if (hasAny(text, HELP_WORDS)) {
    // "help me find dolo" is a search with "help" in front of it.
    const rest = remainder(text, HELP_WORDS);
    if (!rest) return { kind: "help" };
    const inner = parseOfflineIntent(rest);
    return inner.kind === "unknown" && rest.split(" ").length > 4 ? { kind: "help" } : inner;
  }

  // ---- About the current page ----
  if (
    hasAny(text, ["यह पेज", "ये पेज", "इस पेज", "हे पेज", "या पेज", "this page", "is page", "current page", "where am i", "read page", "explain page", "page kya", "ye page", "yeh page", "screen"])
  ) {
    return { kind: "pageInfo" };
  }

  // ---- How-to questions ----
  // ("how much / how many" are data questions, not how-tos.)
  if (
    /^(?:how (?:to|do|can|should|will)|steps|guide|process)\b/.test(text) ||
    hasAny(text, ["कैसे", "कसे", "कसा", "कशी", "how to", "how do i", "how can i", "kaise", "kase", "kasa", "kashi", "kaisa"])
  ) {
    for (const topic of HOW_TO_ORDER) {
      if (hasAny(text, HOW_TO[topic].keys)) return { kind: "howTo", topic };
    }
    return { kind: "help", miss: true };
  }

  // ---- Navigation ("open expenses", "go to billing") ----
  // Invoice numbers come before navigation, so "open bill 42" opens the bill, not Billing.
  // Stored numbers are INV-YYYYMMDD-NNNN: "inv-20261124-1" is padded to match "-0001".
  const invNo = /\binv-?(\d{8})-?(\d{1,6})\b/i.exec(text);
  if (invNo) return { kind: "invoice", id: `INV-${invNo[1]}-${invNo[2].padStart(4, "0")}` };
  const billNo = /\b(?:invoice|bill)\s*(?:no|number|#)?\s*(\d{1,9})\b/.exec(text);
  if (billNo) return { kind: "invoice", id: billNo[1] };
  if (hasAny(text, ["this invoice", "this bill", "explain invoice", "explain bill", "invoice details", "bill details"])) {
    return { kind: "invoice" };
  }
  if (hasAny(text, ["credit note", "credit notes", "sale return", "sales return"])) return { kind: "howTo", topic: "saleReturn" };
  // "delete bill" / "cancel invoice" / "edit bill" are how-tos, not a trip to the Billing page.
  if (hasAny(text, ["bill", "bills", "invoice", "invoices", "sale", "बिल"])) {
    if (hasAny(text, HOW_TO.cancelBill.keys) || hasAny(text, ["remove", "galat", "wrong", "रद्द", "डिलीट"])) return { kind: "howTo", topic: "cancelBill" };
    if (hasAny(text, ["edit", "change", "modify", "correct", "update", "badlo", "बदल"])) return { kind: "howTo", topic: "editBill" };
    if (hasAny(text, HOW_TO.saleReturn.keys)) return { kind: "howTo", topic: "saleReturn" };
    if (hasAny(text, HOW_TO.print.keys)) return { kind: "howTo", topic: "print" };
  }

  // A customer's bills: "bills of rahul", "rahul ke bills", "rahul history", "what did rahul buy"
  const billsOf =
    /^(?:(?:last|recent|old|previous|all)\s+)?(?:bills?|invoices?|history|purchases?|बिल)\s+(?:of|for|by)\s+(.+)$/.exec(text) ??
    /^(.+?)\s+(?:(?:ke|ki|ka|che|chi|चे|के|की|का)\s+)?(?:bills|invoices|history|बिल)$/.exec(text) ??
    /^what did\s+(.+?)\s+(?:buy|purchase|take)$/.exec(text);
  if (billsOf) {
    const name = remainder(billsOf[1], ["customer", "last", "recent", "all"]);
    // "purchase history", "sales history", "today bills" are not customer names.
    if (name && !NOT_A_NAME.has(name)) return { kind: "customerBills", query: name };
  }

  // A medicine's batches / expiry dates / MRP: "batches of dolo", "dolo batches", "mrp of crocin", "expiry date of pan 40"
  const batchesOf =
    /^(?:batch(?:es)?|expiry dates?|expiry|mrp|price|rate|details?|info)\s+(?:of|for)\s+(.+)$/.exec(text) ??
    /^(.+?)\s+(?:batch(?:es)?|expiry dates?|mrp|price|rate|details)$/.exec(text);
  if (batchesOf) {
    const name = remainder(batchesOf[1], ["medicine"]);
    // "customer details", "gst rate", "near expiry" are not medicine names.
    if (name && !NOT_A_NAME.has(name) && !NOT_A_MEDICINE.has(name)) return { kind: "medicineBatches", query: name };
  }

  // Today's bills by payment mode: "payment split", "how much cash today", "upi today" (not "cash book")
  if (
    !hasAny(text, ["cash book", "cashbook", "cheque", "cheques"]) &&
    (hasAny(text, ["payment split", "payment mode", "payment modes", "by payment", "cash upi", "cash and upi", "mode wise", "modewise"]) ||
      (hasAny(text, ["cash", "upi", "card", "gpay", "phonepe", "paytm", "कैश", "नकद", "रोख"]) &&
        (words.length <= 2 || hasAny(text, ["today", "aaj", "आज", "आजची", "how much", "kitna", "kitni", "किती", "कितना"]))))
  ) {
    return { kind: "paymentSplit" };
  }

  const navMatch = /^(?:open|go to|goto|take me to|show page|navigate to|jump to|kholo|khol)\s+(.+)$/.exec(text) ?? /^(.+)\s+(?:kholo|khol|page|खोलो|खोलें|उघडा)$/.exec(text);
  if (navMatch) {
    const target = findPage(navMatch[1]);
    if (target) return { kind: "navigate", target };
  }

  // ---- Data snapshots ----
  if (/^(?:sale|sales|bikri|vikri|बिक्री|विक्री|सेल)$/.test(text)) return { kind: "todaySales" };
  if (hasAny(text, ["who has to pay", "who needs to pay", "who will pay", "kisko paise dene", "kisne paise dene", "pending payments"])) {
    return { kind: "customerDues" };
  }
  if (
    hasAny(text, ["कम स्टॉक", "स्टॉक कम", "स्टॉक खत्म", "कमी स्टॉक", "स्टॉक कमी", "low stock", "out of stock", "stock out", "reorder", "kam stock", "stock kam", "shortage", "short items", "stock khatam", "finished stock", "need to order"])
  ) {
    return { kind: "lowStock" };
  }
  if (hasPrefix(text, ["expir", "expiry", "एक्सपायर", "एक्सपायरी", "एक्स्पायरी", "मुदत"]) || hasAny(text, ["near expiry", "khatam hone", "date over", "short expiry"])) {
    return { kind: "expiring" };
  }
  if (hasAny(text, ["सबसे ज्यादा बिकने", "ज्यादा बिकने", "सर्वाधिक विक", "top selling", "top sellers", "best selling", "best seller", "best sellers", "fast moving", "most sold", "top medicines", "top products", "top items", "zyada bikne", "popular"])) {
    return { kind: "topSelling" };
  }
  const PERIOD_WORDS: [SalesPeriod, readonly string[]][] = [
    ["yesterday", ["yesterday", "yesterdays", "kal", "kalchi", "kalcha", "कल", "काल"]],
    ["last7", ["last 7 days", "last seven days", "past 7 days", "past week", "last week", "pichle hafte", "पिछले हफ्ते", "मागील आठवडा"]],
    ["week", ["this week", "week", "weekly", "is hafte", "hafte", "hafta", "इस हफ्ते", "हफ्ते", "सप्ताह", "आठवडा", "आठवड्याची"]],
    ["month", ["this month", "month", "monthly", "is mahine", "mahine", "mahina", "इस महीने", "महीने", "महीना", "महिना", "महिन्याची"]],
  ];
  const SALE_STEMS = ["बिक्री", "बिक", "सेल", "विक्री", "धंदा", "कमाई", "कलेक्शन", "बिल", "sale", "sell", "sold", "revenue", "business", "income", "earning", "collection", "vikri", "bikri", "kamai", "dhanda", "bill", "turnover"];
  for (const [period, periodWords] of PERIOD_WORDS) {
    if (!hasAny(text, periodWords)) continue;
    // With a sales word, or on its own ("yesterday", "this month") — not "yesterday udhaar" or "monthly report".
    if (hasPrefix(text, SALE_STEMS) || !remainder(text, [...periodWords, "this", "is", "इस"])) return { kind: "salesPeriod", period };
  }

  if (
    (hasAny(text, ["आज", "आजची", "आजचा", "today", "todays", "today's", "aaj", "aajchi", "aajka", "aaj ki", "abhi tak"]) &&
      (hasPrefix(text, ["बिक्री", "बिक", "सेल", "विक्री", "धंदा", "कमाई", "कलेक्शन", "बिल", "sale", "sell", "sold", "revenue", "business", "income", "earning", "collection", "vikri", "bikri", "kamai", "dhanda", "bill"]))) ||
    hasAny(text, ["how much did we sell", "sales so far"])
  ) {
    return { kind: "todaySales" };
  }

  // ---- Suppliers ----
  if (hasAny(text, SUPPLIER_WORDS)) {
    const name = remainder(text, [...SUPPLIER_WORDS, ...UDHAAR_WORDS, "pay", "payment", "pending", "how much", "total"]);
    return { kind: "supplierPayables", query: name || undefined };
  }

  // ---- Customer udhaar ----
  if (hasAny(text, UDHAAR_WORDS)) {
    const name = remainder(text, [...UDHAAR_WORDS, "customer", "customers", "who", "kis", "kaun", "pending", "total", "top", "highest", "most", "list", "today", "aaj", "आज", "now", "abhi", "people", "log", "लोग", "kal", "कल", "yesterday", "all", "sab", "सब"]);
    return name && !NOT_A_NAME.has(name) ? { kind: "customerBalance", query: name } : { kind: "customerDues" };
  }

  // ---- Medicine stock ----
  if (hasAny(text, STOCK_WORDS)) {
    const name = remainder(text, [...STOCK_WORDS, "medicine", "tablet", "tablets", "strip", "strips", "dawai", "dawa", "we", "left"]);
    if (name) return { kind: "medicineStock", query: name };
    return { kind: "navigate", target: { href: "/dashboard/inventory", label: "Inventory" } };
  }

  // ---- A bare page name ("expenses", "reports") ----
  if (words.length <= 3) {
    const target = findPage(text);
    if (target && target.href !== "/dashboard/inventory" && target.href !== "/dashboard/customers" && target.href !== "/dashboard/suppliers") {
      return { kind: "navigate", target };
    }
  }

  // Unmatched: the widget tries it as a medicine name, then a customer name, before giving up.
  return { kind: "unknown", query: remainder(text, []) || text };
}

// ---------------------------------------------------------------- canned replies

export const OFFLINE_HELP_TEXT =
  "**Here's what I can do** (instant, straight from your store data):\n\n" +
  "- **Sales** — \"today sales\", \"yesterday sales\", \"this week sales\", \"this month sales\"\n" +
  "- **Payment split** — \"payment split\", \"how much cash today\"\n" +
  "- **Low stock** — \"low stock\" or `/stock`\n" +
  "- **Expiring soon** — \"expiring\" or `/expiring`\n" +
  "- **Medicine stock** — \"dolo stock\" (small typos are fine: \"dollo\")\n" +
  "- **Batches, expiry & MRP** — \"batches of dolo\", \"mrp of crocin\"\n" +
  "- **Customer udhaar** — \"rahul udhaar\", or `/udhaar` for everyone who owes\n" +
  "- **A customer's bills** — \"bills of rahul\"\n" +
  "- **Supplier dues** — \"supplier dues\" or `/supplier`\n" +
  "- **A bill** — \"INV-20261124-0001\" or `/invoice 0001`\n" +
  "- **Top sellers** — \"top selling\" or `/top`\n" +
  "- **Open a page** — \"open expenses\", \"go to billing\"\n" +
  "- **How-to** — \"how to return a bill\", \"how to add purchase\", \"how to file GST\"\n" +
  "- **This page** — \"what is this page\"\n\n" +
  "**Shortcuts:** **Alt + A** or **Ctrl + /** opens me · **Alt + N** medicine search · **Alt + C** customer · **Alt + H** hold bill · **Esc** close.";

export function greetingText(hourIST: number): string {
  const part = hourIST < 12 ? "Good morning" : hourIST < 17 ? "Good afternoon" : "Good evening";
  return (
    `${part}! 👋 I'm your counter assistant.\n\n` +
    "Try **today sales**, **low stock**, **expiring**, a medicine name like **dolo stock**, or a customer like **rahul udhaar**. " +
    "Type **help** for everything I can do."
  );
}

export const THANKS_TEXT = "You're welcome! Anything else? Type **help** to see what I can check.";

export function navigateText(target: NavTarget): string {
  return `Opening **${target.label}** → [${target.label}](${target.href})`;
}

export function unknownText(query: string): string {
  return (
    `I couldn't find anything for **"${cell(query)}"**. I don't use AI, so I understand short, specific requests like:\n\n` +
    "- `dolo stock` · `rahul udhaar` · `today sales` · `low stock` · `expiring`\n" +
    "- `bills of rahul` · `batches of dolo` · `this week sales` · `open expenses`\n\n" +
    "Type **help** for the full list."
  );
}

const PAGE_INFO: { prefix: string; title: string; text: string }[] = [
  { prefix: "/dashboard/billing", title: "Billing (POS)", text: "Make bills here. Search or scan a medicine, pick the customer, choose the payment mode and save. Batches are picked earliest-expiry first and expired stock is blocked.\n\nKeys: **Alt + N** search · **Alt + C** customer · **Alt + H** hold bill." },
  { prefix: "/dashboard/sales/", title: "Invoice", text: "One bill. From here you can print (A4 or thermal), share on WhatsApp, **Edit** it, or make a **Return** (credit note). Ask me \"this invoice\" for its summary." },
  { prefix: "/dashboard/inventory/opening-stock", title: "Opening stock", text: "Enter or upload the stock you had before starting RxSync, batch-wise with expiry." },
  { prefix: "/dashboard/inventory/stock-count", title: "Stock count", text: "Enter physical counts; differences are posted as logged stock adjustments." },
  { prefix: "/dashboard/inventory", title: "Inventory", text: "All medicines with stock, batches, expiry and reorder levels. Ask me \"low stock\", \"expiring\" or \"<medicine> stock\" for a quick check." },
  { prefix: "/dashboard/purchases", title: "Purchases", text: "Supplier bills. A purchase adds stock batch-wise and updates what you owe the supplier. Open one to edit or return items to the supplier." },
  { prefix: "/dashboard/orders", title: "Orders", text: "Shortbook and reorder suggestions, and purchase orders to send to suppliers." },
  { prefix: "/dashboard/customers", title: "Customers", text: "Customer list with udhaar balances, history and contact details. Ask me \"<name> udhaar\" for a balance." },
  { prefix: "/dashboard/suppliers", title: "Suppliers", text: "Supplier list with what you owe each one. Record payments from a supplier's page." },
  { prefix: "/dashboard/outstanding", title: "Outstanding", text: "Everyone who owes you money, oldest first. Collect payments and send WhatsApp reminders from here." },
  { prefix: "/dashboard/ledger", title: "Ledger", text: "Party-wise ledger: every bill, payment and adjustment with a running balance." },
  { prefix: "/dashboard/daily-collection", title: "Daily collection", text: "Cash, UPI, card and credit collected per day, including udhaar received." },
  { prefix: "/dashboard/gross-profit", title: "Gross profit", text: "Sales minus purchase cost per bill and per medicine." },
  { prefix: "/dashboard/expenses", title: "Expenses", text: "Shop expenses (rent, salary, electricity…). They feed profit & loss." },
  { prefix: "/dashboard/reports", title: "Reports", text: "Sales, purchase, stock and GST reports, including the GSTR-1 workbook download." },
  { prefix: "/dashboard/accounts", title: "Accounts", text: "Cash book, cheques, payables and the GST working paper." },
  { prefix: "/dashboard/refills", title: "Refill reminders", text: "Customers due to refill regular medicines, with WhatsApp reminders." },
  { prefix: "/dashboard/digest", title: "Daily digest", text: "A one-page summary of the day: sales, collections, stock alerts." },
  { prefix: "/dashboard/insights", title: "Insights", text: "Deeper analysis: margins, ABC, dead stock, doctors, valuation, profit & loss." },
  { prefix: "/dashboard/compliance", title: "Compliance", text: "Schedule H/H1 register, pharmacist log, narcotics, licences, fridge log and disposal." },
  { prefix: "/dashboard/settings", title: "Settings", text: "Store details, GSTIN, print format, team members and subscription." },
  { prefix: "/dashboard/backup", title: "Backup", text: "Download all your data as an Excel file." },
  { prefix: "/dashboard", title: "Dashboard", text: "Today at a glance: sales, low stock, expiring batches, udhaar to collect, sales trend and rush hours. Ask me \"today sales\" or \"low stock\" for the details." },
];

export function pageInfoText(pathname: string | null | undefined): string {
  const path = pathname ?? "";
  const page = PAGE_INFO.find((p) => path.startsWith(p.prefix));
  if (!page) return "This page is part of RxSync. Type **help** to see what I can check for you.";
  return `**You're on: ${page.title}**\n\n${page.text}`;
}

export function howToText(topic: HowToTopic): string {
  return HOW_TO[topic].text;
}
