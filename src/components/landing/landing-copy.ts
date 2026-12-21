// All visible text of the home page, in the app's three languages. Every
// statement here must stay true to what RxSync actually does (see the note at
// the top of landing-page.tsx). Brand and product terms (RxSync, Udhaar, GST,
// UPI, WhatsApp, FEFO, HSN, Schedule H) are kept as they are in every language.
// The assistant chat bubbles are fixed Hindi/Marathi samples on purpose.

import type { Locale } from "@/i18n/config";
import { PLAN_PRICE, YEARLY_SAVING, inr } from "@/lib/plans";

type Pair = { before: string; after: string };
type Item = { title: string; text: string };

type PlanCard = {
  title: string;
  sub: string;
  price: string;
  per: string;
  /** The "exclusive of GST" line, with the GST-inclusive total. */
  tax: string;
  monthly: string;
  items: string[];
  cta: string;
};

export type HeroSlideIcon = "pos" | "scan" | "expiry" | "udhaar" | "insights";

export type HeroSlide = {
  id: string;
  icon: HeroSlideIcon;
  src: string;
  tabletSrc: string;
  mobileSrc: string;
  alt: string;
  tabLabel: string;
  badge: string;
  cardTitle: string;
  cardSub: string;
  cardTone: "success" | "warning" | "primary";
};

export type LandingCopy = {
  extra: {
    liveCounter: string;
    voice: string;
    oldTag: string;
    newTag: string;
    fefoBanner: string;
    taxInvoice: string;
    invItem: string;
    invBatch: string;
    invQty: string;
    invAmount: string;
    freeQty: string;
    upiQr: string;
    totalBill: string;
    formats: string;
    gstLine: string;
    ledgerHistory: string;
    creditLine: string;
    ledgerBadge: string;
    radarSub: string;
    nearExpiry: string;
    expiryLine: string;
    expiryBadge: string;
    freeTag: string;
    waMessage: string;
    waSent: string;
    voucherTitle: string;
    voucherReceived: string;
    voucherBalance: string;
    sampleNote: string;
  };
  nav: { features: string; demo: string; howItWorks: string; pricing: string; faq: string; windowsApp: string };
  login: string;
  startTrial: string;
  menu: { open: string; tagline: string; support: string; whatsapp: string };
  /** One-tap WhatsApp chat entry points: short labels plus the message each one pre-fills. */
  wa: { chat: string; talk: string; ask: string; msgGeneral: string; msgDemo: string; msgPricing: string; msgFaq: string };
  hero: {
    chip: string;
    /** What the plans cost per month after the trial, built from the real plan prices. */
    priceLine: string;
    title: string;
    sub: string;
    cta: string;
    demo: string;
    ticks: [string, string, string];
    slides: HeroSlide[];
    carouselControls: {
      regionLabel: string;
      previous: string;
      next: string;
      pause: string;
      play: string;
      slideOf: string;
    };
  };
  stats: { eyebrow: string; items: [string, string][] };
  problems: { eyebrow: string; title: string; items: Pair[] };
  demo: {
    tabs: {
      pos: string;
      invoice: string;
      udhaar: string;
      expiry: string;
    };
    window: string;
    keys: [string, string, string];
    scanOrType: string;
    head: [string, string, string, string, string, string, string];
    exp: string;
    off: string;
    mrp: string;
    qty: string;
    grandTotal: string;
    pay: [string, string, string, string];
    eyebrow: string;
    title: string;
    text: string;
    ticks: [string, string, string, string];
    cta: string;
    tabInfo: {
      pos: { title: string; text: string; ticks: [string, string, string, string]; cta: string };
      invoice: { title: string; text: string; ticks: [string, string, string, string]; cta: string };
      udhaar: { title: string; text: string; ticks: [string, string, string, string]; cta: string };
      expiry: { title: string; text: string; ticks: [string, string, string, string]; cta: string };
    };
    invoicePreview: {
      storeName: string;
      dlNo: string;
      gstin: string;
      billTo: string;
      doctor: string;
      date: string;
      invNo: string;
      scanQr: string;
      taxSummary: string;
    };
    udhaarPreview: {
      customer: string;
      phone: string;
      balance: string;
      dueLabel: string;
      sendWhatsApp: string;
      printReceipt: string;
      history: [string, string, string][];
    };
    expiryPreview: {
      badge: string;
      fefoNote: string;
      returnCta: string;
      returnDone: { title: string; rows: [string, string][]; note: string; hide: string };
      items: [string, string, string, string][];
    };
  };
  features: { eyebrow: string; title: string; items: Item[] };
  spotlights: { eyebrow: string; title: string; text: string; note: string; alt: string }[];
  safety: { eyebrow: string; title: string; sub: string; items: Item[] };
  roles: { eyebrow: string; title: string; note: string; items: { badge: string; title: string; text: string }[] };
  assistant: {
    eyebrow: string;
    title: string;
    text: string;
    ticks: [string, string, string];
    name: string;
    share: string;
    cashUpi: string;
  };
  steps: { eyebrow: string; title: string; items: Item[]; cta: string };
  /** Windows app section (shown only when an installer is published). {size} = MB, {version}. */
  desktop: { eyebrow: string; title: string; text: string; points: string[]; cta: string; meta: string; note: string; heroLink: string; offline: string; backOnline: string };
  /** For owners who already use other billing software: bring your lists across. */
  switching: { eyebrow: string; title: string; sub: string; items: Item[]; bringsTitle: string; brings: string[]; reassure: string; guide: string; note: string; cta: string; help: string; msg: string };
  compare: {
    eyebrow: string;
    title: string;
    oldWay: string;
    oldShort: string;
    withRx: string;
    rows: [string, string][];
  };
  pricing: {
    eyebrow: string;
    title: string;
    sub: string;
    trial: { title: string; sub: string; per: string; items: string[]; cta: string };
    /** Paid packages: 6 months and 12 months. */
    plans: {
      best: string;
      save: string;
      sixMonth: PlanCard;
      yearly: PlanCard;
      sameTitle: string;
      sameItems: string[];
      diffTitle: string;
      diffHead: [string, string, string];
      diffRows: [string, string, string][];
      trust: { title: string; text: string }[];
      howTo: string;
      gstNote: string;
    };
    questions: string;
  };
  faq: { eyebrow: string; title: string; items: { q: string; a: string }[]; morePre: string; moreLink: string };
  final: { chip: string; title: string; text: string; cta: string; email: string; whatsapp: string; photoAlt: string };
  footer: {
    tagline: string;
    product: string;
    helpLegal: string;
    terms: string;
    privacy: string;
    helpFaq: string;
    contact: string;
    whatsappUs: string;
    copyright: string;
    made: string;
  };
};

const en: LandingCopy = {
  extra: {
    liveCounter: "Live POS Counter",
    voice: "Voice input · EN / हिं / मरा",
    oldTag: "The old way",
    newTag: "With RxSync",
    fefoBanner: "FEFO: earliest batch K891 (Exp 08/27) auto-selected for Augmentin",
    taxInvoice: "TAX INVOICE",
    invItem: "Item (HSN)",
    invBatch: "Batch",
    invQty: "Qty",
    invAmount: "Amount",
    freeQty: "1+1 free",
    upiQr: "UPI QR",
    totalBill: "Total bill",
    formats: "A4 sheet & 80mm thermal receipt",
    gstLine: "GST worked out per line",
    ledgerHistory: "Recent ledger",
    creditLine: "Credit limit per customer",
    ledgerBadge: "Running balance",
    radarSub: "Earliest expiry first",
    nearExpiry: "2 near expiry",
    expiryLine: "Earliest-expiring batch is picked at the counter",
    expiryBadge: "Shelf-life alerts",
    freeTag: "+1 free",
    waMessage: "Namaste Ramesh ji, your balance at Mahalaxmi Medical is ₹4,260. Last payment: ₹1,000 on 02 Oct. Thank you!",
    waSent: "Opens WhatsApp with this message ready to send",
    voucherTitle: "PAYMENT RECEIPT (जमा पावती)",
    voucherReceived: "Received from Ramesh Patil: ₹1,000 (Cash / UPI)",
    voucherBalance: "Balance after payment: ₹4,260",
    sampleNote: "Sample preview",
  },
  nav: { features: "Features", demo: "Live Demo", howItWorks: "How it works", pricing: "Pricing", faq: "FAQ", windowsApp: "Windows app" },
  login: "Log in",
  startTrial: "Start free trial",
  menu: {
    open: "Open navigation menu",
    tagline: "Billing, stock, expiry, Udhaar & GST for Indian medical stores",
    support: "Support",
    whatsapp: "WhatsApp",
  },
  wa: {
    chat: "Chat with us on WhatsApp",
    talk: "Prefer to talk first? Chat with us on WhatsApp",
    ask: "Ask us on WhatsApp",
    msgGeneral: "Hi, I would like to know more about RxSync.",
    msgDemo: "Hi, I run a pharmacy and would like a quick demo of RxSync.",
    msgPricing: "Hi, I have a question about RxSync pricing.",
    msgFaq: "Hi, I have a question about RxSync.",
  },
  hero: {
    chip: "14-day free trial · No card needed",
    priceLine: `After the trial, plans work out to about ${inr(Math.min(Math.round(PLAN_PRICE["6m"] / 6), Math.round(PLAN_PRICE["12m"] / 12)))} a month. No card needed to start.`,
    title: "Run your medical store from one screen.",
    sub: "Billing, stock, expiry, Udhaar and GST invoices for Indian pharmacies — fast at the counter, clear for the owner, in English, Hindi and Marathi.",
    cta: "Start your 14-day free trial →",
    demo: "See how billing works",
    ticks: ["Website + Windows app", "Setup in minutes", "Your data stays private"],
    slides: [
      {
        id: "pos-billing",
        icon: "pos",
        src: "/landing/scenarios/pos-billing.jpg",
        tabletSrc: "/landing/scenarios/pos-billing-tablet.jpg",
        mobileSrc: "/landing/scenarios/pos-billing-mobile.jpg",
        alt: "Woman pharmacist scanning a medicine blister strip at a modern Indian medical store counter with RxSync POS open on a laptop",
        tabLabel: "Counter billing",
        badge: "Live POS Counter",
        cardTitle: "Bill #INV-0142 · ₹1,240",
        cardSub: "Paid via UPI · GST invoice ready",
        cardTone: "success",
      },
      {
        id: "bill-scan",
        icon: "scan",
        src: "/landing/scenarios/bill-scan.jpg",
        tabletSrc: "/landing/scenarios/bill-scan-tablet.jpg",
        mobileSrc: "/landing/scenarios/bill-scan-mobile.jpg",
        alt: "Sikh pharmacy manager photographing a supplier purchase invoice with his smartphone beside medicine cartons and an RxSync inventory screen",
        tabLabel: "Bill scan & stock",
        badge: "Purchase Bill Scan",
        cardTitle: "Supplier bill · 42 lines read",
        cardSub: "Batches, MRP & stock updated",
        cardTone: "primary",
      },
      {
        id: "expiry-fefo",
        icon: "expiry",
        src: "/landing/scenarios/expiry-fefo.jpg",
        tabletSrc: "/landing/scenarios/expiry-fefo-tablet.jpg",
        mobileSrc: "/landing/scenarios/expiry-fefo-mobile.jpg",
        alt: "Woman pharmacist in a cotton saree and white lab coat inspecting medicine boxes on illuminated shelves while checking expiry alerts on an RxSync tablet",
        tabLabel: "Expiry & FEFO",
        badge: "Shelf Expiry Radar",
        cardTitle: "3 medicines expiring",
        cardSub: "Return to distributor this month",
        cardTone: "warning",
      },
      {
        id: "udhaar-whatsapp",
        icon: "udhaar",
        src: "/landing/scenarios/udhaar-whatsapp.jpg",
        tabletSrc: "/landing/scenarios/udhaar-whatsapp-tablet.jpg",
        mobileSrc: "/landing/scenarios/udhaar-whatsapp-mobile.jpg",
        alt: "Neighborhood medical store owner handing medicines to a smiling customer at the counter while sending a WhatsApp receipt from RxSync",
        tabLabel: "Udhaar & WhatsApp",
        badge: "Udhaar & Customer Care",
        cardTitle: "Ramesh Patil · ₹4,260 due",
        cardSub: "WhatsApp receipt & UPI link sent",
        cardTone: "success",
      },
      {
        id: "owner-insights",
        icon: "insights",
        src: "/landing/scenarios/owner-insights.jpg",
        tabletSrc: "/landing/scenarios/owner-insights-tablet.jpg",
        mobileSrc: "/landing/scenarios/owner-insights-mobile.jpg",
        alt: "Woman medical store owner reviewing daily sales and GST reports on her laptop over evening tea at the pharmacy counter",
        tabLabel: "Owner & GST",
        badge: "Daily Summary & GST",
        cardTitle: "Today's collection · ₹38,450",
        cardSub: "GSTR-1 export & Windows app synced",
        cardTone: "primary",
      },
    ],
    carouselControls: {
      regionLabel: "RxSync pharmacy scenarios",
      previous: "Previous scenario",
      next: "Next scenario",
      pause: "Pause slideshow",
      play: "Play slideshow",
      slideOf: "Scenario {n} of {total}",
    },
  },
  stats: {
    eyebrow: "Built for Indian medical stores",
    items: [
      ["2", "Ways to work: website & Windows app"],
      ["3", "Languages: English, हिंदी, मराठी"],
      ["0", "Notebooks needed for Udhaar"],
      ["GST", "Invoicing & credit notes built in"],
    ],
  },
  problems: {
    eyebrow: "A modern apothecary",
    title: "Why chemists are leaving the notebook behind",
    items: [
      { before: "Expired medicines found too late on dusty racks.", after: "Expiring-soon and low-stock lists before they cost you money." },
      { before: "Udhaar written in loose notebooks, dues forgotten.", after: "Every customer's Udhaar, payments and UPI pay links in one clear ledger." },
      { before: "GST invoices and returns worked out by hand.", after: "GST invoices, credit notes and GSTR-ready reports, built in." },
    ],
  },
  demo: {
    tabs: {
      pos: "Counter POS",
      invoice: "GST Invoice & QR",
      udhaar: "Udhaar Ledger",
      expiry: "Expiry & Returns",
    },
    window: "Billing · Quick sale",
    keys: ["F2 Search", "Alt+H Hold", "F8 Checkout"],
    scanOrType: "Scan or type",
    head: ["Medicine", "Batch", "Exp", "MRP", "Qty", "Disc", "Total"],
    exp: "Exp",
    off: "off",
    mrp: "MRP",
    qty: "Qty",
    grandTotal: "Grand total (incl. GST)",
    pay: ["Cash", "UPI QR", "Card", "Udhaar"],
    eyebrow: "Speed at the counter",
    title: "Scan or search, pick the batch, done.",
    text: "RxSync picks the earliest-expiring batch first (FEFO), applies discounts and free items, and works out the GST for you.",
    ticks: [
      "Barcode scanning with a USB scanner or the phone camera",
      "Keyboard shortcuts so your hands never leave the keys",
      "Hold a bill and serve the next customer in the rush",
      "Take cash, UPI, card or mark it as Udhaar",
    ],
    cta: "Try fast billing free →",
    tabInfo: {
      pos: {
        title: "Scan or search, pick the batch, done.",
        text: "RxSync picks the earliest-expiring batch first (FEFO), applies discounts and free items, and works out the GST for you.",
        ticks: [
          "Barcode scanning with a USB scanner or the phone camera",
          "Keyboard shortcuts so your hands never leave the keys",
          "Hold a bill and serve the next customer in the rush",
          "Take cash, UPI, card or mark it as Udhaar",
        ],
        cta: "Try fast billing free →",
      },
      invoice: {
        title: "GST Tax Invoices with Instant UPI QR",
        text: "Generate compliant A4 and 80mm thermal receipts with drug license number, HSN codes, and auto-generated payment QR codes.",
        ticks: [
          "Calculates 0%, 5%, and 18% pharma GST automatically",
          "Prints on standard A4 or 3-inch thermal POS printers",
          "Dynamic UPI QR prefilled with bill balance",
          "Shows your drug license number and GSTIN on every bill",
        ],
        cta: "Preview GST Invoicing →",
      },
      udhaar: {
        title: "Zero-Loss Udhaar Ledger with WhatsApp",
        text: "Replace unorganized paper diaries with an audit-proof customer khata. Record partial payments, generate formal जमा पावती, and share updates on WhatsApp.",
        ticks: [
          "Automated running balance ledger for every customer",
          "1-click WhatsApp bill and ledger statement sharing",
          "Issue payment receipt vouchers (जमा पावती)",
          "Set customer credit limits to protect against bad debts",
        ],
        cta: "Explore Udhaar Management →",
      },
      expiry: {
        title: "Stop Losing Money on Expired Medicines",
        text: "RxSync automatically enforces FEFO at billing and monitors shelf life weeks in advance, so you return unsold strips to stockists before the expiry deadline.",
        ticks: [
          "Earliest-expiring batches auto-selected at POS",
          "Color-coded shelf radar: Red (<30 days), Amber (<90 days)",
          "Export near-expiry lists for stockist returns",
          "Prevent selling expired stock at the counter",
        ],
        cta: "Protect Your Stock Today →",
      },
    },
    invoicePreview: {
      storeName: "MAHALAXMI MEDICAL & GENERAL STORES",
      dlNo: "D.L. No: MH-TZ5-204910",
      gstin: "GSTIN: 27AABCM9821R1ZM",
      billTo: "Patient: Suresh Patil",
      doctor: "Dr. A. K. Joshi",
      date: "12-Oct-2026",
      invNo: "INV-202610-0142",
      scanQr: "Scan with any UPI app to pay ₹368.05",
      taxSummary: "Taxable: ₹350.52 | CGST 2.5%: ₹8.76 | SGST 2.5%: ₹8.77",
    },
    udhaarPreview: {
      customer: "Ramesh Patil",
      phone: "+91 98220 44321",
      balance: "₹4,260",
      dueLabel: "Total Udhaar Due",
      sendWhatsApp: "Share Bill & Ledger on WhatsApp",
      printReceipt: "Print Payment Voucher (जमा पावती)",
      history: [
        ["10 Oct", "Bill #INV-0891 (Augmentin, Shelcal)", "+₹650"],
        ["02 Oct", "Payment received · Cash / UPI GPay", "-₹1,000"],
        ["28 Sep", "Bill #INV-0764 (Pan 40, Dolo 650)", "+₹480"],
      ],
    },
    expiryPreview: {
      badge: "FEFO Stock Radar",
      fefoNote: "Batch K891 automatically picked for billing because it expires first.",
      returnCta: "Generate Stockist Return (Credit Note)",
      returnDone: {
        title: "Credit Note CN-0142 created",
        rows: [
          ["Stockist", "Shree Medico Distributors"],
          ["Item", "Azithral 500mg · Batch AZ-902"],
          ["Quantity", "8 strips"],
          ["Credit value", "₹1,184"],
        ],
        note: "Sample preview. In RxSync it's saved, deducts stock and reduces what you owe the stockist.",
        hide: "Hide preview",
      },
      items: [
        ["Azithral 500mg", "Batch AZ-902 · 8 strips", "Expires in 18 days", "urgent"],
        ["Combiflam Plus", "Batch CF-411 · 14 strips", "Expires in 55 days", "warning"],
        ["Augmentin 625", "Batch K891 · 22 strips", "Expires in Aug 2027", "fefo"],
      ],
    },
  },
  features: {
    eyebrow: "Everything in one app",
    title: "Everything your chemist shop needs, in one place",
    items: [
      { title: "Fast counter billing", text: "Type a few letters or scan the barcode. The earliest-expiring batch is picked for you." },
      { title: "GST invoices & credit notes", text: "A4 and 80mm thermal printing with HSN, CGST, SGST and IGST." },
      { title: "Bills on WhatsApp", text: "Share the bill as a PDF on WhatsApp, straight from the invoice." },
      { title: "UPI QR on your bills", text: "Add your shop's UPI once. Customers scan the bill and pay the amount due." },
      { title: "Udhaar & payment links", text: "Track each customer's balance, record payments and send a link to pay." },
      { title: "Expiry & low-stock alerts", text: "See what is expiring soon and what is running low, so you return or reorder in time." },
      { title: "Purchases & supplier dues", text: "Enter purchase bills, update stock and track what you owe each supplier." },
      { title: "Reports & Schedule H", text: "Daily collection, gross profit, GST reports and the Schedule H/H1 register." },
    ],
  },
  spotlights: [
    {
      eyebrow: "WhatsApp & payments",
      title: "Share the bill on WhatsApp in one tap",
      text: "No lost thermal slips. Send a clean PDF bill with your shop name, drug licence number and UPI QR (set up once in Settings), so customers can pay from home or at the counter.",
      note: "The QR asks for the exact amount due",
      alt: "Store owner showing a digital bill on his phone to a smiling customer",
    },
    {
      eyebrow: "Stock control",
      title: "Never sell an expired strip again",
      text: "RxSync suggests the batch closest to expiry first (FEFO) and lists what is expiring soon, so you can return unsold strips to your stockist in time.",
      note: "Spot expiring stock early",
      alt: "Pharmacist checking medicine stock on a tablet in front of organised shelves",
    },
    {
      eyebrow: "Profit at a glance",
      title: "Know your profit every evening, over chai",
      text: "Close the counter with clarity: cash, UPI and card collection, gross profit and supplier dues, without a calculator.",
      note: "Turn on a daily summary email with sales and top sellers",
      alt: "Pharmacy owner smiling at a sales chart on her laptop, with a cup of chai",
    },
  ],
  safety: {
    eyebrow: "Safe for real money",
    title: "Mistakes happen. Your records stay right.",
    sub: "Corrections never leave your numbers out of step.",
    items: [
      { title: "Edits that keep the numbers right", text: "Edit a bill or a payment and stock, GST and Udhaar are recalculated for you." },
      { title: "Every change has a history", text: "Changes need a reason and are kept in the bill's history and the activity log." },
      { title: "The right people, the right access", text: "Only owners and pharmacists can edit or cancel bills. Counter staff can't." },
      { title: "Your store's data stays yours", text: "Each store's data is kept separate from every other store, and only your team's accounts can use your store." },
    ],
  },
  roles: {
    eyebrow: "Team roles",
    title: "One app for the whole team, with the right access for each role",
    note: "Staff, pharmacist and accountant logins come with the 12-month plan. Each works on one device at a time.",
    items: [
      { badge: "Owner", title: "Store owner", text: "Full control: billing, stock, purchases, expenses, profit and the team." },
      { badge: "Pharmacist", title: "Pharmacist", text: "Billing, stock, purchases and bill corrections. Sees purchase costs and profit." },
      { badge: "Accounts", title: "Accountant", text: "Expenses, supplier payments and reports, including profit." },
      { badge: "Staff", title: "Counter staff", text: "Billing, returns and customer payments. Purchase costs and profit stay hidden." },
    ],
  },
  assistant: {
    eyebrow: "Built-in assistant",
    title: "Ask RxSync, in your language.",
    text: "Ask about stock, customer dues or today's sales by typing or speaking — in English, Hindi (हिंदी) or Marathi (मराठी).",
    ticks: [
      "Speak your question in English, Hindi or Marathi",
      "Share a customer's balance on WhatsApp in one tap",
      "Plain answers, no accounting jargon",
    ],
    name: "RxSync Assistant",
    share: "Share balance on WhatsApp",
    cashUpi: "Cash ₹14,200 · UPI ₹24,250",
  },
  steps: {
    eyebrow: "Easy start",
    title: "Live on your counter in 3 easy steps",
    items: [
      { title: "Sign up in a minute", text: "Enter your store name, your name and your email, then confirm the code we email you. No card needed." },
      { title: "Add your medicines", text: "Import your Excel or CSV list, or add medicines one by one." },
      { title: "Start billing", text: "Scan your first medicine and print a GST bill on a thermal or A4 printer." },
    ],
    cta: "Create my store →",
  },
  desktop: {
    eyebrow: "Website + Windows app",
    title: "Internet gone? Keep billing.",
    text: "Install RxSync on your shop computer. When the internet drops, the counter keeps making bills. They are saved on the computer and sent to your RxSync account by themselves when the internet comes back.",
    points: [
      "Counter billing works without internet",
      "Bills are sent automatically when you are back online",
      "Prints on your shop's receipt printer",
      "Same login as the website, no extra cost",
    ],
    cta: "Download for Windows",
    meta: "Windows 10 / 11 · {size} MB · Version {version}",
    note: "Purchases, reports and settings need internet. Open the app once with internet so it can copy your medicines and stock.",
    heroLink: "Also for Windows: billing even without internet →",
    offline: "No internet: bills saved on this computer",
    backOnline: "Back online: 3 bills sent",
  },
  switching: {
    eyebrow: "Switching is easy",
    title: "Already using Marg, Busy or another software?",
    sub: "You don't start from zero. Bring your lists across and run both side by side during the free trial.",
    items: [
      { title: "Export from your old software", text: "Save your medicine list, customers and suppliers as an Excel or CSV file. Look for an export or report-to-Excel option." },
      { title: "Upload to RxSync", text: "RxSync matches the columns for you and shows what it will import before anything is saved. Supplier bills can come in from Excel too." },
      { title: "Check, then switch when you are ready", text: "Bill in both for a few days during the 14-day trial. Move over completely when you are comfortable." },
    ],
    bringsTitle: "What comes across",
    brings: ["Medicines and opening stock","Customers and udhaar balances","Suppliers","Supplier bills"],
    reassure: "Importing only reads your file. Nothing changes in your old software.",
    guide: "Read the full guide: what to compare and how to move",
    note: "Not sure how to export? Message us and we will help you through it.",
    cta: "Start your free trial",
    help: "Ask us on WhatsApp",
    msg: "Hi RxSync, I use another billing software and want to move my data. Can you help?",
  },
  compare: {
    eyebrow: "Before & after",
    title: "The upgrade at your counter",
    oldWay: "Notebook & calculator",
    oldShort: "Old way",
    withRx: "With RxSync",
    rows: [
      ["Slow queues during evening doctor hours", "Fast billing with barcode scan and instant search"],
      ["Expired medicines found when a customer asks", "Expiring-soon and low-stock lists on your dashboard"],
      ["Udhaar lost in old diaries", "A clear Udhaar ledger with WhatsApp payment links"],
      ["Stressful month-end GST work", "GST invoices, credit notes and GST reports ready"],
    ],
  },
  pricing: {
    eyebrow: "Pricing",
    title: "Simple pricing, no surprises",
    sub: "Try every feature free for 14 days, no card needed. Then choose 6 or 12 months. The software is the same either way.",
    trial: {
      title: "14-day free trial",
      sub: "Use everything at your counter before you decide.",
      per: " / 14 days",
      items: ["Every feature included", "No card or payment details", "Staff logins included while you try", "Your records stay if you decide to wait"],
      cta: "Start the free trial",
    },
    plans: {
      best: "Better value",
      save: `${inr(YEARLY_SAVING)} less than two 6-month plans`,
      sixMonth: {
        title: "6 months",
        sub: "A good way to start.",
        price: inr(PLAN_PRICE["6m"]),
        per: "",
        tax: `One payment for 6 months`,
        monthly: `Works out to ${inr(Math.round(PLAN_PRICE["6m"] / 6))} a month`,
        items: ["Every feature included", "1 computer + 1 phone or tablet at a time", "Owner login only"],
        cta: "Choose 6 months",
      },
      yearly: {
        title: "12 months",
        sub: "For a counter that runs on RxSync every day.",
        price: inr(PLAN_PRICE["12m"]),
        per: "",
        tax: `One payment for 12 months`,
        monthly: `Works out to ${inr(Math.round(PLAN_PRICE["12m"] / 12))} a month`,
        items: ["Every feature included", "2 computers + 1 phone or tablet at a time", "Staff, pharmacist & accountant logins"],
        cta: "Choose 12 months",
      },
      sameTitle: "Included in every plan",
      sameItems: [
        "Billing with barcode scanning",
        "Stock with batches and expiry alerts (FEFO)",
        "GST invoices, returns and credit notes",
        "Udhaar ledger and supplier payments",
        "WhatsApp PDF bills and UPI QR",
        "Daily summary email",
        "English, हिंदी and मराठी",
      ],
      diffTitle: "Where the plans differ",
      diffHead: ["", "6 months", "12 months"],
      diffRows: [
        ["Owner login signed in at once", "1 computer + 1 phone or tablet", "2 computers + 1 phone or tablet"],
        ["Staff, pharmacist & accountant logins", "Not included", "Included, one device each"],
      ],
      trust: [
        { title: "No card to start", text: "The 14-day trial asks for no payment details." },
        { title: "A heads-up before your plan ends", text: "We email you before it ends, and billing keeps working for 7 days after." },
        { title: "A receipt for every payment", text: "Open it any time from Settings → Plan & Billing." },
        { title: "Your records stay yours", text: "If a plan ends, your bills, stock and Udhaar stay saved." },
      ],
      howTo: "To start a plan, email or message us. We confirm your payment by UPI or bank transfer, switch your plan on and send a receipt.",
      gstNote: "These are the final prices. No GST is charged for now.",
    },
    questions: "Questions about plans? Email",
  },
  faq: {
    eyebrow: "Common questions",
    title: "Frequently asked questions",
    items: [
      {
        q: "Do I need a new computer or barcode scanner?",
        a: "No. RxSync runs in the browser on any computer, laptop, tablet or phone. A USB barcode scanner works like a keyboard, phones can scan with the camera, and bills print from the browser on A4 or 80mm receipt printers. There is also a free Windows app for the counter computer.",
      },
      {
        q: "Does RxSync work without internet?",
        a: "Yes, with the free Windows app on your counter computer: billing keeps working when the internet goes off. Bills are saved on the computer and sent to your account by themselves when the internet comes back. Purchases, reports and settings need internet, and so does the website.",
      },
      {
        q: "Does it work in Hindi and Marathi?",
        a: "Yes. Switch the app to Hindi or Marathi in one tap. The assistant also understands questions in all three languages.",
      },
      {
        q: "Can I import my existing medicine list?",
        a: "Yes. Upload your Excel or CSV file and RxSync matches the columns for you. You can also add medicines one by one.",
      },
      {
        q: "Already using Marg, Busy or another billing software?",
        a: "Export your medicine list, your customers and your suppliers to Excel from your old software, then upload them to RxSync. You can also upload a supplier bill from Excel as a purchase. Run both side by side during the free trial before you switch.",
      },
      {
        q: "Does it handle GST and Schedule H medicines?",
        a: "Yes. HSN codes, the 0/5/18% GST slabs, CGST/SGST/IGST, credit notes and the Schedule H/H1 register are built in.",
      },
      {
        q: "Can I print on a thermal receipt printer?",
        a: "Yes. Print 80mm thermal receipts or A4 invoices straight from the browser, or share the bill as a PDF on WhatsApp.",
      },
      {
        q: "Is my store's data private?",
        a: "Yes. Each store's data is kept separate from every other store, and changes to bills are recorded with a reason. RxSync needs an internet connection to work.",
      },
      {
        q: "Can I use RxSync on more than one device?",
        a: "Yes. On the 6-month plan your login works on 1 computer and 1 phone or tablet at the same time. The 12-month plan allows 2 computers and 1 phone or tablet. If you sign in somewhere that is already in use, RxSync asks whether to end the other session first.",
      },
      {
        q: "Can my staff have their own logins?",
        a: "Yes, on the 12-month plan. Add your pharmacist, accountant and counter staff with the right access for each; every staff login works on one device at a time. The 6-month plan is for the owner's login only.",
      },
    ],
    morePre: "More answers on the",
    moreLink: "FAQ page",
  },
  final: {
    chip: "14-day free trial · No card needed",
    title: "Give your counter 14 days. You won't go back to the notebook.",
    text: "Set up your store in minutes and run billing, stock and Udhaar from one screen, on the website or the Windows app.",
    cta: "Start your free trial →",
    email: "Email us",
    whatsapp: "Talk on WhatsApp",
    photoAlt: "Pharmacist working at the modern pharmacy billing counter with an organized store",
  },
  footer: {
    tagline: "Run your medical store from one screen. Billing, stock, expiry, Udhaar and GST for Indian pharmacies.",
    product: "Product",
    helpLegal: "Help & legal",
    terms: "Terms of Service",
    privacy: "Privacy Policy",
    helpFaq: "Help & FAQ",
    contact: "Contact",
    whatsappUs: "WhatsApp us",
    copyright: "RxSync. Made with care for Indian medical stores.",
    made: "Made for Bharat's pharmacists",
  },
};

const hi: LandingCopy = {
  extra: {
    liveCounter: "लाइव काउंटर",
    voice: "वॉइस इनपुट · EN / हिं / मरा",
    oldTag: "पुराना तरीका",
    newTag: "RxSync के साथ",
    fefoBanner: "FEFO: Augmentin के लिए सबसे पहले एक्सपायर होने वाला बैच K891 (08/27) अपने-आप चुना गया",
    taxInvoice: "टैक्स इनवॉइस",
    invItem: "आइटम (HSN)",
    invBatch: "बैच",
    invQty: "मात्रा",
    invAmount: "रकम",
    freeQty: "1+1 फ़्री",
    upiQr: "UPI QR",
    totalBill: "कुल बिल",
    formats: "A4 शीट और 80mm थर्मल रसीद",
    gstLine: "हर लाइन पर GST का हिसाब",
    ledgerHistory: "हाल का खाता",
    creditLine: "हर ग्राहक की उधार सीमा",
    ledgerBadge: "रनिंग बैलेंस",
    radarSub: "पहले एक्सपायर, पहले बिक्री",
    nearExpiry: "2 जल्द एक्सपायर",
    expiryLine: "काउंटर पर सबसे पहले एक्सपायर होने वाला बैच चुना जाता है",
    expiryBadge: "एक्सपायरी अलर्ट",
    freeTag: "+1 फ़्री",
    waMessage: "नमस्ते रमेश जी, महालक्ष्मी मेडिकल में आपका बकाया ₹4,260 है। पिछला भुगतान: 02 अक्तूबर को ₹1,000। धन्यवाद!",
    waSent: "यही संदेश तैयार करके WhatsApp खुलता है",
    voucherTitle: "जमा पावती (भुगतान रसीद)",
    voucherReceived: "रमेश पाटिल से प्राप्त: ₹1,000 (नकद / UPI)",
    voucherBalance: "भुगतान के बाद बकाया: ₹4,260",
    sampleNote: "नमूना प्रीव्यू",
  },
  nav: { features: "सुविधाएँ", demo: "लाइव डेमो", howItWorks: "कैसे काम करता है", pricing: "कीमत", faq: "सवाल-जवाब", windowsApp: "Windows ऐप" },
  login: "लॉग इन",
  startTrial: "मुफ़्त ट्रायल शुरू करें",
  menu: {
    open: "मेन्यू खोलें",
    tagline: "भारतीय मेडिकल स्टोर के लिए बिलिंग, स्टॉक, एक्सपायरी, उधार और GST",
    support: "सपोर्ट",
    whatsapp: "WhatsApp",
  },
  wa: {
    chat: "WhatsApp पर हमसे बात करें",
    talk: "पहले बात करना चाहते हैं? WhatsApp पर हमसे चैट करें",
    ask: "WhatsApp पर पूछें",
    msgGeneral: "नमस्ते, मुझे RxSync के बारे में और जानकारी चाहिए।",
    msgDemo: "नमस्ते, मेरा मेडिकल स्टोर है और मुझे RxSync का एक छोटा डेमो चाहिए।",
    msgPricing: "नमस्ते, मुझे RxSync की कीमत के बारे में एक सवाल है।",
    msgFaq: "नमस्ते, मुझे RxSync के बारे में एक सवाल है।",
  },
  hero: {
    chip: "14 दिन मुफ़्त ट्रायल · कार्ड की ज़रूरत नहीं",
    priceLine: `ट्रायल के बाद प्लान लगभग ${inr(Math.min(Math.round(PLAN_PRICE["6m"] / 6), Math.round(PLAN_PRICE["12m"] / 12)))} प्रति माह पड़ता है। शुरू करने के लिए कार्ड नहीं चाहिए।`,
    title: "अपना मेडिकल स्टोर एक ही स्क्रीन से चलाएँ।",
    sub: "भारतीय फ़ार्मेसी के लिए बिलिंग, स्टॉक, एक्सपायरी, उधार और GST इनवॉइस — काउंटर पर तेज़, मालिक के लिए साफ़, अंग्रेज़ी, हिंदी और मराठी में।",
    cta: "14 दिन का मुफ़्त ट्रायल शुरू करें →",
    demo: "देखें बिलिंग कैसे काम करती है",
    ticks: ["वेबसाइट + Windows ऐप", "मिनटों में सेटअप", "आपका डेटा निजी रहता है"],
    slides: [
      {
        id: "pos-billing",
        icon: "pos",
        src: "/landing/scenarios/pos-billing.jpg",
        tabletSrc: "/landing/scenarios/pos-billing-tablet.jpg",
        mobileSrc: "/landing/scenarios/pos-billing-mobile.jpg",
        alt: "मेडिकल स्टोर काउंटर पर दवा की स्ट्रिप स्कैन करती महिला फ़ार्मासिस्ट, लैपटॉप पर RxSync बिलिंग स्क्रीन खुली हुई",
        tabLabel: "काउंटर बिलिंग",
        badge: "लाइव POS काउंटर",
        cardTitle: "बिल #INV-0142 · ₹1,240",
        cardSub: "UPI से भुगतान · GST इनवॉइस तैयार",
        cardTone: "success",
      },
      {
        id: "bill-scan",
        icon: "scan",
        src: "/landing/scenarios/bill-scan.jpg",
        tabletSrc: "/landing/scenarios/bill-scan-tablet.jpg",
        mobileSrc: "/landing/scenarios/bill-scan-mobile.jpg",
        alt: "सप्लायर का खरीद बिल स्मार्टफोन से स्कैन करते फ़ार्मेसी मैनेजर, पास में दवा के डिब्बे और RxSync स्टॉक स्क्रीन",
        tabLabel: "बिल स्कैन और स्टॉक",
        badge: "परचेज़ बिल स्कैन",
        cardTitle: "सप्लायर बिल · 42 आइटम पढ़े",
        cardSub: "बैच, MRP और स्टॉक अपडेट",
        cardTone: "primary",
      },
      {
        id: "expiry-fefo",
        icon: "expiry",
        src: "/landing/scenarios/expiry-fefo.jpg",
        tabletSrc: "/landing/scenarios/expiry-fefo-tablet.jpg",
        mobileSrc: "/landing/scenarios/expiry-fefo-mobile.jpg",
        alt: "सफ़ेद कोट और कॉटन साड़ी में शेल्फ़ पर दवाइयों की एक्सपायरी जाँचती महिला फ़ार्मासिस्ट, हाथ में टैबलेट पर RxSync एक्सपायरी अलर्ट",
        tabLabel: "एक्सपायरी और FEFO",
        badge: "शेल्फ़ एक्सपायरी अलर्ट",
        cardTitle: "3 दवाइयाँ एक्सपायर होने वाली हैं",
        cardSub: "इसी महीने डिस्ट्रीब्यूटर को लौटाएँ",
        cardTone: "warning",
      },
      {
        id: "udhaar-whatsapp",
        icon: "udhaar",
        src: "/landing/scenarios/udhaar-whatsapp.jpg",
        tabletSrc: "/landing/scenarios/udhaar-whatsapp-tablet.jpg",
        mobileSrc: "/landing/scenarios/udhaar-whatsapp-mobile.jpg",
        alt: "काउंटर पर ग्राहक को दवा देते मुस्कुराते मेडिकल स्टोर मालिक और फ़ोन पर WhatsApp रसीद",
        tabLabel: "उधार और WhatsApp",
        badge: "उधार और ग्राहक सेवा",
        cardTitle: "रमेश पाटिल · ₹4,260 बाकी",
        cardSub: "WhatsApp रसीद और UPI लिंक भेजा",
        cardTone: "success",
      },
      {
        id: "owner-insights",
        icon: "insights",
        src: "/landing/scenarios/owner-insights.jpg",
        tabletSrc: "/landing/scenarios/owner-insights-tablet.jpg",
        mobileSrc: "/landing/scenarios/owner-insights-mobile.jpg",
        alt: "शाम की चाय के साथ लैपटॉप पर RxSync की दैनिक बिक्री और GST रिपोर्ट देखती महिला मेडिकल स्टोर मालिक",
        tabLabel: "मालिक रिपोर्ट और GST",
        badge: "दैनिक सार और GST",
        cardTitle: "आज की कुल बिक्री · ₹38,450",
        cardSub: "GSTR-1 रिपोर्ट और Windows ऐप सिंक",
        cardTone: "primary",
      },
    ],
    carouselControls: {
      regionLabel: "RxSync फ़ार्मेसी दृश्य",
      previous: "पिछला दृश्य",
      next: "अगला दृश्य",
      pause: "स्लाइडशो रोकें",
      play: "स्लाइडशो चलाएँ",
      slideOf: "दृश्य {n} / {total}",
    },
  },
  stats: {
    eyebrow: "भारतीय मेडिकल स्टोर के लिए बना",
    items: [
      ["2", "काम के दो तरीके: वेबसाइट और Windows ऐप"],
      ["3", "भाषाएँ: English, हिंदी, मराठी"],
      ["0", "उधार के लिए नोटबुक की ज़रूरत"],
      ["GST", "इनवॉइस और क्रेडिट नोट पहले से मौजूद"],
    ],
  },
  problems: {
    eyebrow: "आधुनिक केमिस्ट",
    title: "केमिस्ट नोटबुक क्यों छोड़ रहे हैं",
    items: [
      { before: "धूल भरी रैक पर एक्सपायर दवाइयाँ बहुत देर से मिलती हैं।", after: "नुकसान से पहले जल्द एक्सपायर होने वाली और कम स्टॉक की सूची।" },
      { before: "उधार खुले पन्नों में लिखा, बकाया भूल गए।", after: "हर ग्राहक का उधार, भुगतान और UPI पेमेंट लिंक एक साफ़ खाते में।" },
      { before: "GST इनवॉइस और रिटर्न हाथ से निकालना।", after: "GST इनवॉइस, क्रेडिट नोट और GSTR के लिए तैयार रिपोर्ट, पहले से मौजूद।" },
    ],
  },
  demo: {
    tabs: {
      pos: "काउंटर बिलिंग",
      invoice: "GST इनवॉइस और QR",
      udhaar: "उधार खाता",
      expiry: "एक्सपायरी और वापसी",
    },
    window: "बिलिंग · क्विक सेल",
    keys: ["F2 खोजें", "Alt+H होल्ड", "F8 चेकआउट"],
    scanOrType: "स्कैन करें या टाइप करें",
    head: ["दवा", "बैच", "एक्सप.", "MRP", "मात्रा", "छूट", "कुल"],
    exp: "एक्सप.",
    off: "छूट",
    mrp: "MRP",
    qty: "मात्रा",
    grandTotal: "कुल योग (GST सहित)",
    pay: ["नकद", "UPI QR", "कार्ड", "उधार"],
    eyebrow: "काउंटर पर रफ़्तार",
    title: "स्कैन करें या खोजें, बैच चुनें, बस।",
    text: "RxSync सबसे पहले एक्सपायर होने वाला बैच (FEFO) चुनता है, छूट और फ़्री आइटम लगाता है, और GST निकाल देता है।",
    ticks: [
      "USB स्कैनर या फ़ोन कैमरे से बारकोड स्कैन",
      "कीबोर्ड शॉर्टकट, ताकि हाथ कीबोर्ड से न हटें",
      "भीड़ में बिल होल्ड करें और अगला ग्राहक निपटाएँ",
      "नकद, UPI, कार्ड लें या उधार में डालें",
    ],
    cta: "तेज़ बिलिंग मुफ़्त आज़माएँ →",
    tabInfo: {
      pos: {
        title: "स्कैन करें या खोजें, बैच चुनें, बस।",
        text: "RxSync सबसे पहले एक्सपायर होने वाला बैच (FEFO) चुनता है, छूट और फ़्री आइटम लगाता है, और GST निकाल देता है।",
        ticks: [
          "USB स्कैनर या फ़ोन कैमरे से बारकोड स्कैन",
          "कीबोर्ड शॉर्टकट, ताकि हाथ कीबोर्ड से न हटें",
          "भीड़ में बिल होल्ड करें और अगला ग्राहक निपटाएँ",
          "नकद, UPI, कार्ड लें या उधार में डालें",
        ],
        cta: "तेज़ बिलिंग मुफ़्त आज़माएँ →",
      },
      invoice: {
        title: "तुरंत UPI QR के साथ GST इनवॉइस",
        text: "ड्रग लाइसेंस नंबर, HSN कोड और अपने-आप बनने वाले UPI QR के साथ वैध A4 और 80mm थर्मल रसीदें निकालें।",
        ticks: [
          "दवाइयों के 0%, 5% और 18% GST स्लैब अपने-आप निकालता है",
          "साधारण A4 या 3-इंच थर्मल प्रिंटर पर आसानी से प्रिंट",
          "बिल की सही बकाया रकम के साथ डायनामिक UPI QR",
          "हर बिल पर आपका ड्रग लाइसेंस नंबर और GSTIN",
        ],
        cta: "GST इनवॉइसिंग देखें →",
      },
      udhaar: {
        title: "WhatsApp के साथ सुरक्षित उधार खाता",
        text: "कागज़ की डायरी छोड़ें और हर ग्राहक का पक्का खाता रखें। आंशिक भुगतान दर्ज करें, जमा पावती निकालें और WhatsApp पर भेजें।",
        ticks: [
          "हर ग्राहक के लिए ऑटोमैटिक रनिंग बैलेंस लेजर",
          "एक टैप में WhatsApp पर बिल और खाते का हिसाब भेजें",
          "भुगतान रसीद वाउचर (जमा पावती) प्रिंट करें",
          "डूबते पैसों से बचने के लिए उधार की सीमा (क्रेडिट लिमिट) तय करें",
        ],
        cta: "उधार खाता समझें →",
      },
      expiry: {
        title: "एक्सपायर दवाओं से नुकसान बंद करें",
        text: "RxSync बिलिंग पर FEFO लागू करता है और हफ़्तों पहले अलर्ट देता है, ताकि बिना बिके पत्ते समय पर स्टॉकिस्ट को लौटा सकें।",
        ticks: [
          "काउंटर पर सबसे पहले एक्सपायर होने वाला बैच खुद चुना जाता है",
          "रंगों से पहचान: लाल (<30 दिन), पीला (<90 दिन)",
          "स्टॉकिस्ट वापसी के लिए एक्सपायरी लिस्ट एक क्लिक में निकालें",
          "काउंटर पर एक्सपायर दवा बिकने से रोकें",
        ],
        cta: "अपना स्टॉक सुरक्षित करें →",
      },
    },
    invoicePreview: {
      storeName: "महालक्ष्मी मेडिकल एवं जनरल स्टोर्स",
      dlNo: "D.L. नं: MH-TZ5-204910",
      gstin: "GSTIN: 27AABCM9821R1ZM",
      billTo: "मरीज़: सुरेश पाटिल",
      doctor: "डॉ. ए. के. जोशी",
      date: "12-अक्तू-2026",
      invNo: "INV-202610-0142",
      scanQr: "किसी भी UPI ऐप से ₹368.05 चुकाने के लिए स्कैन करें",
      taxSummary: "कर योग्य: ₹350.52 | CGST 2.5%: ₹8.76 | SGST 2.5%: ₹8.77",
    },
    udhaarPreview: {
      customer: "रमेश पाटिल",
      phone: "+91 98220 44321",
      balance: "₹4,260",
      dueLabel: "कुल बकाया उधार",
      sendWhatsApp: "WhatsApp पर बिल व खाता भेजें",
      printReceipt: "जमा पावती प्रिंट करें (रसीद वाउचर)",
      history: [
        ["10 अक्तू", "बिल #INV-0891 (Augmentin, Shelcal)", "+₹650"],
        ["02 अक्तू", "प्राप्त भुगतान · Cash / UPI GPay", "-₹1,000"],
        ["28 सित", "बिल #INV-0764 (Pan 40, Dolo 650)", "+₹480"],
      ],
    },
    expiryPreview: {
      badge: "FEFO स्टॉक रडार",
      fefoNote: "बैच K891 पहले एक्सपायर हो रहा है, इसलिए बिलिंग में अपने-आप चुना गया।",
      returnCta: "स्टॉकिस्ट वापसी बनाएं (क्रेडिट नोट)",
      returnDone: {
        title: "क्रेडिट नोट CN-0142 बन गया",
        rows: [
          ["स्टॉकिस्ट", "श्री मेडिको डिस्ट्रीब्यूटर्स"],
          ["आइटम", "Azithral 500mg · बैच AZ-902"],
          ["मात्रा", "8 पत्ते"],
          ["क्रेडिट राशि", "₹1,184"],
        ],
        note: "यह नमूना प्रिव्यू है। RxSync में यह सेव होता है, स्टॉक घटाता है और स्टॉकिस्ट को देय राशि कम करता है।",
        hide: "प्रिव्यू छिपाएं",
      },
      items: [
        ["Azithral 500mg", "बैच AZ-902 · 8 पत्ते", "18 दिन में एक्सपायर", "urgent"],
        ["Combiflam Plus", "बैच CF-411 · 14 पत्ते", "55 दिन में एक्सपायर", "warning"],
        ["Augmentin 625", "बैच K891 · 22 पत्ते", "अगस्त 2027 में एक्सपायर", "fefo"],
      ],
    },
  },
  features: {
    eyebrow: "सब कुछ एक ऐप में",
    title: "आपकी केमिस्ट दुकान को जो चाहिए, सब एक जगह",
    items: [
      { title: "तेज़ काउंटर बिलिंग", text: "कुछ अक्षर टाइप करें या बारकोड स्कैन करें। सबसे पहले एक्सपायर होने वाला बैच अपने-आप चुना जाता है।" },
      { title: "GST इनवॉइस और क्रेडिट नोट", text: "A4 और 80mm थर्मल प्रिंटिंग, HSN, CGST, SGST और IGST के साथ।" },
      { title: "WhatsApp पर बिल", text: "इनवॉइस से सीधे बिल को PDF के रूप में WhatsApp पर भेजें।" },
      { title: "बिल पर UPI QR", text: "दुकान का UPI एक बार जोड़ें। ग्राहक बिल स्कैन करके बकाया रकम चुका सकते हैं।" },
      { title: "उधार और पेमेंट लिंक", text: "हर ग्राहक का बैलेंस देखें, भुगतान दर्ज करें और पेमेंट लिंक भेजें।" },
      { title: "एक्सपायरी और कम स्टॉक अलर्ट", text: "देखें क्या जल्द एक्सपायर हो रहा है और क्या कम है, ताकि समय पर लौटाएँ या मँगवाएँ।" },
      { title: "खरीद और सप्लायर का बकाया", text: "खरीद बिल दर्ज करें, स्टॉक अपडेट करें और देखें हर सप्लायर को कितना देना है।" },
      { title: "रिपोर्ट और Schedule H", text: "दैनिक वसूली, सकल मुनाफ़ा, GST रिपोर्ट और Schedule H/H1 रजिस्टर।" },
    ],
  },
  spotlights: [
    {
      eyebrow: "WhatsApp और पेमेंट",
      title: "बिल WhatsApp पर एक टैप में भेजें",
      text: "थर्मल पर्ची खोने की झंझट नहीं। दुकान का नाम, ड्रग लाइसेंस नंबर और UPI QR (सेटिंग्स में एक बार जोड़ें) वाला साफ़ PDF बिल भेजें, ताकि ग्राहक घर से या काउंटर पर भुगतान कर सकें।",
      note: "QR में बकाया रकम पहले से भरी होती है",
      alt: "दुकान मालिक मुस्कुराते ग्राहक को फ़ोन पर डिजिटल बिल दिखाते हुए",
    },
    {
      eyebrow: "स्टॉक नियंत्रण",
      title: "अब कभी एक्सपायर पत्ता न बेचें",
      text: "RxSync सबसे पहले एक्सपायर होने वाला बैच (FEFO) सुझाता है और जल्द एक्सपायर होने वाले स्टॉक की सूची दिखाता है, ताकि बिना बिके पत्ते समय पर स्टॉकिस्ट को लौटाएँ।",
      note: "एक्सपायर होने वाला स्टॉक जल्दी पहचानें",
      alt: "फ़ार्मासिस्ट सजी हुई अलमारियों के सामने टैबलेट पर दवा का स्टॉक देखते हुए",
    },
    {
      eyebrow: "मुनाफ़ा एक नज़र में",
      title: "हर शाम चाय पर जानें अपना मुनाफ़ा",
      text: "काउंटर बंद करते समय साफ़ तस्वीर: नकद, UPI और कार्ड की वसूली, सकल मुनाफ़ा और सप्लायर का बकाया, बिना कैलकुलेटर के।",
      note: "बिक्री और टॉप सेलर के साथ रोज़ाना सारांश ईमेल चालू करें",
      alt: "फ़ार्मेसी मालकिन लैपटॉप पर बिक्री का चार्ट देखकर मुस्कुराती हुई, पास में चाय का कप",
    },
  ],
  safety: {
    eyebrow: "पैसों के हिसाब के लिए सुरक्षित",
    title: "गलतियाँ होती हैं। आपका रिकॉर्ड सही रहता है।",
    sub: "सुधार के बाद भी आपके आँकड़े गड़बड़ नहीं होते।",
    items: [
      { title: "ऐसे बदलाव जो हिसाब सही रखें", text: "बिल या भुगतान बदलें, तो स्टॉक, GST और उधार अपने-आप दोबारा निकल जाते हैं।" },
      { title: "हर बदलाव का इतिहास", text: "बदलाव के लिए कारण देना पड़ता है, और वह बिल के इतिहास व एक्टिविटी लॉग में रहता है।" },
      { title: "सही लोग, सही अधिकार", text: "बिल सिर्फ़ मालिक और फ़ार्मासिस्ट बदल या रद्द कर सकते हैं। काउंटर स्टाफ़ नहीं कर सकता।" },
      { title: "आपकी दुकान का डेटा आपका", text: "हर दुकान का डेटा दूसरी दुकानों से अलग रहता है, और सिर्फ़ आपकी टीम के खाते आपकी दुकान चला सकते हैं।" },
    ],
  },
  roles: {
    eyebrow: "टीम की भूमिकाएँ",
    title: "पूरी टीम के लिए एक ऐप, हर भूमिका के लिए सही अधिकार",
    note: "स्टाफ़, फ़ार्मासिस्ट और अकाउंटेंट लॉगिन 12 महीने के प्लान में मिलते हैं। हर लॉगिन एक समय में एक डिवाइस पर चलता है।",
    items: [
      { badge: "मालिक", title: "दुकान मालिक", text: "पूरा नियंत्रण: बिलिंग, स्टॉक, खरीद, खर्च, मुनाफ़ा और टीम।" },
      { badge: "फ़ार्मासिस्ट", title: "फ़ार्मासिस्ट", text: "बिलिंग, स्टॉक, खरीद और बिल सुधार। खरीद की कीमत और मुनाफ़ा देख सकते हैं।" },
      { badge: "अकाउंट्स", title: "अकाउंटेंट", text: "खर्च, सप्लायर भुगतान और रिपोर्ट, मुनाफ़े सहित।" },
      { badge: "स्टाफ़", title: "काउंटर स्टाफ़", text: "बिलिंग, रिटर्न और ग्राहक भुगतान। खरीद की कीमत और मुनाफ़ा छिपे रहते हैं।" },
    ],
  },
  assistant: {
    eyebrow: "बिल्ट-इन असिस्टेंट",
    title: "RxSync से अपनी भाषा में पूछें।",
    text: "स्टॉक, ग्राहकों के बकाया या आज की बिक्री के बारे में लिखकर या बोलकर पूछें — अंग्रेज़ी, हिंदी या मराठी में।",
    ticks: [
      "अंग्रेज़ी, हिंदी या मराठी में बोलकर सवाल पूछें",
      "ग्राहक का बैलेंस एक टैप में WhatsApp पर भेजें",
      "सीधे जवाब, हिसाब-किताब की भारी भाषा नहीं",
    ],
    name: "RxSync असिस्टेंट",
    share: "बैलेंस WhatsApp पर भेजें",
    cashUpi: "नकद ₹14,200 · UPI ₹24,250",
  },
  steps: {
    eyebrow: "आसान शुरुआत",
    title: "3 आसान कदमों में आपके काउंटर पर चालू",
    items: [
      { title: "एक मिनट में साइन अप करें", text: "दुकान का नाम, अपना नाम और ईमेल डालें, फिर ईमेल से आया कोड पक्का करें। कार्ड की ज़रूरत नहीं।" },
      { title: "अपनी दवाइयाँ जोड़ें", text: "अपनी Excel या CSV सूची इम्पोर्ट करें, या दवाइयाँ एक-एक करके जोड़ें।" },
      { title: "बिलिंग शुरू करें", text: "पहली दवा स्कैन करें और थर्मल या A4 प्रिंटर पर GST बिल निकालें।" },
    ],
    cta: "मेरी दुकान बनाएँ →",
  },
  desktop: {
    eyebrow: "वेबसाइट + Windows ऐप",
    title: "इंटरनेट गया? बिलिंग चालू रखें।",
    text: "अपनी दुकान के कंप्यूटर पर RxSync इंस्टॉल करें। इंटरनेट बंद होने पर भी काउंटर पर बिल बनते रहेंगे। बिल कंप्यूटर में सुरक्षित रहते हैं और इंटरनेट वापस आते ही अपने-आप आपके RxSync खाते में चले जाते हैं।",
    points: [
      "बिना इंटरनेट के काउंटर बिलिंग",
      "इंटरनेट आते ही बिल अपने-आप भेजे जाते हैं",
      "दुकान के रसीद प्रिंटर पर प्रिंट",
      "वेबसाइट वाला ही लॉगिन, कोई अलग खर्च नहीं",
    ],
    cta: "Windows के लिए डाउनलोड करें",
    meta: "Windows 10 / 11 · {size} MB · वर्ज़न {version}",
    note: "खरीद, रिपोर्ट और सेटिंग के लिए इंटरनेट ज़रूरी है। ऐप को एक बार इंटरनेट के साथ खोलें ताकि आपकी दवाइयाँ और स्टॉक कंप्यूटर में आ जाएँ।",
    heroLink: "Windows पर भी: बिना इंटरनेट बिलिंग →",
    offline: "इंटरनेट नहीं: बिल कंप्यूटर में सुरक्षित",
    backOnline: "इंटरनेट वापस: 3 बिल भेजे गए",
  },
  switching: {
    eyebrow: "बदलना आसान है",
    title: "क्या आप Marg, Busy या कोई और सॉफ़्टवेयर इस्तेमाल करते हैं?",
    sub: "आपको शून्य से शुरू नहीं करना पड़ता। अपनी सूचियाँ साथ लाएँ और मुफ़्त ट्रायल में दोनों साथ चलाकर देखें।",
    items: [
      { title: "पुराने सॉफ़्टवेयर से निकालें", text: "अपनी दवाइयों, ग्राहकों और सप्लायरों की सूची Excel या CSV फ़ाइल में सेव करें। एक्सपोर्ट या रिपोर्ट-टू-Excel का विकल्प ढूँढें।" },
      { title: "RxSync में अपलोड करें", text: "RxSync कॉलम अपने आप मिला देता है और कुछ भी सेव करने से पहले दिखाता है कि क्या इम्पोर्ट होगा। सप्लायर के बिल भी Excel से आ सकते हैं।" },
      { title: "जाँचें, फिर तैयार होने पर बदलें", text: "14 दिन के ट्रायल में कुछ दिन दोनों में बिल बनाएँ। जब सहज हो जाएँ, तब पूरी तरह बदलें।" },
    ],
    bringsTitle: "क्या साथ आता है",
    brings: ["दवाइयाँ और शुरुआती स्टॉक","ग्राहक और उधार बकाया","सप्लायर","सप्लायर के बिल"],
    reassure: "इम्पोर्ट सिर्फ़ आपकी फ़ाइल पढ़ता है। आपके पुराने सॉफ़्टवेयर में कुछ नहीं बदलता।",
    guide: "पूरी गाइड पढ़ें: क्या तुलना करें और कैसे बदलें",
    note: "एक्सपोर्ट करना नहीं आता? हमें मैसेज करें, हम आपकी मदद करेंगे।",
    cta: "मुफ़्त ट्रायल शुरू करें",
    help: "WhatsApp पर पूछें",
    msg: "नमस्ते RxSync, मैं दूसरा बिलिंग सॉफ़्टवेयर इस्तेमाल करता/करती हूँ और अपना डेटा लाना चाहता/चाहती हूँ। क्या आप मदद कर सकते हैं?",
  },
  compare: {
    eyebrow: "पहले और अब",
    title: "आपके काउंटर पर बेहतर बदलाव",
    oldWay: "नोटबुक और कैलकुलेटर",
    oldShort: "पुराना तरीका",
    withRx: "RxSync के साथ",
    rows: [
      ["शाम को डॉक्टर के समय लंबी कतारें", "बारकोड स्कैन और तुरंत सर्च से तेज़ बिलिंग"],
      ["ग्राहक के पूछने पर पता चलता है कि दवा एक्सपायर है", "डैशबोर्ड पर जल्द एक्सपायर और कम स्टॉक की सूची"],
      ["पुरानी डायरियों में खोया उधार", "WhatsApp पेमेंट लिंक के साथ साफ़ उधार खाता"],
      ["महीने के अंत में GST का तनाव", "GST इनवॉइस, क्रेडिट नोट और GST रिपोर्ट तैयार"],
    ],
  },
  pricing: {
    eyebrow: "कीमत",
    title: "सीधी कीमत, कोई चौंकाने वाली बात नहीं",
    sub: "14 दिन हर सुविधा मुफ़्त आज़माएँ, कार्ड की ज़रूरत नहीं। फिर 6 या 12 महीने चुनें। सॉफ़्टवेयर दोनों में एक ही है।",
    trial: {
      title: "14 दिन का मुफ़्त ट्रायल",
      sub: "फ़ैसला करने से पहले अपने काउंटर पर सब कुछ इस्तेमाल करें।",
      per: " / 14 दिन",
      items: ["हर सुविधा शामिल", "कार्ड या भुगतान की जानकारी नहीं", "ट्रायल में स्टाफ़ लॉगिन शामिल", "इंतज़ार करना चाहें तो रिकॉर्ड सुरक्षित रहता है"],
      cta: "मुफ़्त ट्रायल शुरू करें",
    },
    plans: {
      best: "बेहतर वैल्यू",
      save: `6 महीने के दो प्लान से ${inr(YEARLY_SAVING)} कम`,
      sixMonth: {
        title: "6 महीने",
        sub: "शुरुआत का अच्छा तरीका।",
        price: inr(PLAN_PRICE["6m"]),
        per: "",
        tax: `6 महीने के लिए एक बार भुगतान`,
        monthly: `औसतन ${inr(Math.round(PLAN_PRICE["6m"] / 6))} प्रति माह`,
        items: ["हर सुविधा शामिल", "एक समय में 1 कंप्यूटर + 1 फ़ोन या टैबलेट", "केवल मालिक का लॉगिन"],
        cta: "6 महीने चुनें",
      },
      yearly: {
        title: "12 महीने",
        sub: "उस काउंटर के लिए जो रोज़ RxSync पर चलता है।",
        price: inr(PLAN_PRICE["12m"]),
        per: "",
        tax: `12 महीने के लिए एक बार भुगतान`,
        monthly: `औसतन ${inr(Math.round(PLAN_PRICE["12m"] / 12))} प्रति माह`,
        items: ["हर सुविधा शामिल", "एक समय में 2 कंप्यूटर + 1 फ़ोन या टैबलेट", "स्टाफ़, फ़ार्मासिस्ट और अकाउंटेंट लॉगिन"],
        cta: "12 महीने चुनें",
      },
      sameTitle: "हर प्लान में शामिल",
      sameItems: [
        "बारकोड स्कैनिंग के साथ बिलिंग",
        "बैच और एक्सपायरी अलर्ट (FEFO) के साथ स्टॉक",
        "GST इनवॉइस, रिटर्न और क्रेडिट नोट",
        "उधार खाता और सप्लायर भुगतान",
        "WhatsApp PDF बिल और UPI QR",
        "रोज़ाना सारांश ईमेल",
        "English, हिंदी और मराठी",
      ],
      diffTitle: "प्लान में अंतर कहाँ है",
      diffHead: ["", "6 महीने", "12 महीने"],
      diffRows: [
        ["एक साथ साइन इन मालिक का लॉगिन", "1 कंप्यूटर + 1 फ़ोन या टैबलेट", "2 कंप्यूटर + 1 फ़ोन या टैबलेट"],
        ["स्टाफ़, फ़ार्मासिस्ट और अकाउंटेंट लॉगिन", "शामिल नहीं", "शामिल, हर एक एक डिवाइस पर"],
      ],
      trust: [
        { title: "शुरू करने के लिए कार्ड नहीं", text: "14 दिन के ट्रायल में कोई भुगतान जानकारी नहीं माँगी जाती।" },
        { title: "प्लान खत्म होने से पहले सूचना", text: "खत्म होने से पहले हम ईमेल करते हैं, और उसके बाद भी 7 दिन बिलिंग चलती रहती है।" },
        { title: "हर भुगतान की रसीद", text: "सेटिंग्स → Plan & Billing से कभी भी खोलें।" },
        { title: "आपका रिकॉर्ड आपका रहता है", text: "प्लान खत्म होने पर भी आपके बिल, स्टॉक और उधार सुरक्षित रहते हैं।" },
      ],
      howTo: "प्लान शुरू करने के लिए हमें ईमेल या मैसेज करें। हम UPI या बैंक ट्रांसफ़र से आपका भुगतान पुष्ट करते हैं, प्लान चालू करते हैं और रसीद भेजते हैं।",
      gstNote: "ये अंतिम कीमतें हैं। अभी GST नहीं लगाया जाता।",
    },
    questions: "प्लान के बारे में सवाल? ईमेल करें",
  },
  faq: {
    eyebrow: "आम सवाल",
    title: "अक्सर पूछे जाने वाले सवाल",
    items: [
      {
        q: "क्या मुझे नया कंप्यूटर या बारकोड स्कैनर चाहिए?",
        a: "नहीं। RxSync किसी भी कंप्यूटर, लैपटॉप, टैबलेट या फ़ोन के ब्राउज़र में चलता है। USB बारकोड स्कैनर कीबोर्ड की तरह काम करता है, फ़ोन कैमरे से स्कैन कर सकते हैं, और बिल ब्राउज़र से A4 या 80mm रसीद प्रिंटर पर निकलते हैं। काउंटर कंप्यूटर के लिए मुफ़्त Windows ऐप भी है।",
      },
      {
        q: "क्या RxSync बिना इंटरनेट चलता है?",
        a: "हाँ, काउंटर कंप्यूटर पर मुफ़्त Windows ऐप के साथ: इंटरनेट बंद होने पर भी बिलिंग चलती रहती है। बिल कंप्यूटर में सेव होते हैं और इंटरनेट आते ही अपने-आप आपके खाते में चले जाते हैं। खरीद, रिपोर्ट और सेटिंग के लिए इंटरनेट चाहिए, और वेबसाइट के लिए भी।",
      },
      {
        q: "क्या यह हिंदी और मराठी में चलता है?",
        a: "हाँ। ऐप को एक टैप में हिंदी या मराठी में बदलें। असिस्टेंट भी तीनों भाषाओं के सवाल समझता है।",
      },
      {
        q: "क्या मैं अपनी मौजूदा दवाइयों की सूची इम्पोर्ट कर सकता/सकती हूँ?",
        a: "हाँ। अपनी Excel या CSV फ़ाइल अपलोड करें और RxSync कॉलम मिला देता है। दवाइयाँ एक-एक करके भी जोड़ सकते हैं।",
      },
      {
        q: "क्या आप Marg, Busy या कोई और बिलिंग सॉफ़्टवेयर इस्तेमाल करते हैं?",
        a: "अपने पुराने सॉफ़्टवेयर से दवाइयों, ग्राहकों और सप्लायरों की सूची Excel में निकालें और RxSync में अपलोड करें। सप्लायर का बिल भी Excel से खरीद के रूप में अपलोड कर सकते हैं। बदलने से पहले मुफ़्त ट्रायल में दोनों साथ चलाकर देखें।",
      },
      {
        q: "क्या यह GST और Schedule H दवाओं को संभालता है?",
        a: "हाँ। HSN कोड, 0/5/18% GST स्लैब, CGST/SGST/IGST, क्रेडिट नोट और Schedule H/H1 रजिस्टर पहले से मौजूद हैं।",
      },
      {
        q: "क्या मैं थर्मल रसीद प्रिंटर पर प्रिंट कर सकता/सकती हूँ?",
        a: "हाँ। 80mm थर्मल रसीद या A4 इनवॉइस सीधे ब्राउज़र से प्रिंट करें, या बिल को PDF के रूप में WhatsApp पर भेजें।",
      },
      {
        q: "क्या मेरी दुकान का डेटा निजी है?",
        a: "हाँ। हर दुकान का डेटा दूसरी दुकानों से अलग रहता है, और बिल में बदलाव कारण के साथ दर्ज होते हैं। RxSync को चलने के लिए इंटरनेट चाहिए।",
      },
      {
        q: "क्या मैं RxSync एक से ज़्यादा डिवाइस पर चला सकता/सकती हूँ?",
        a: "हाँ। 6 महीने के प्लान में आपका लॉगिन एक साथ 1 कंप्यूटर और 1 फ़ोन या टैबलेट पर चलता है। 12 महीने के प्लान में 2 कंप्यूटर और 1 फ़ोन या टैबलेट। अगर आप ऐसी जगह साइन इन करते हैं जहाँ सीमा भरी है, तो RxSync पूछता है कि दूसरा सेशन खत्म करना है या नहीं।",
      },
      {
        q: "क्या मेरे स्टाफ़ के अपने लॉगिन हो सकते हैं?",
        a: "हाँ, 12 महीने के प्लान में। अपने फ़ार्मासिस्ट, अकाउंटेंट और काउंटर स्टाफ़ को सही एक्सेस के साथ जोड़ें; हर स्टाफ़ लॉगिन एक समय में एक डिवाइस पर चलता है। 6 महीने का प्लान केवल मालिक के लॉगिन के लिए है।",
      },
    ],
    morePre: "और जवाब",
    moreLink: "सवाल-जवाब पेज",
  },
  final: {
    chip: "14 दिन मुफ़्त ट्रायल · कार्ड की ज़रूरत नहीं",
    title: "अपने काउंटर को 14 दिन दें। फिर आप नोटबुक पर नहीं लौटेंगे।",
    text: "मिनटों में अपनी दुकान सेट करें और बिलिंग, स्टॉक व उधार एक ही स्क्रीन से चलाएँ, वेबसाइट पर या Windows ऐप में।",
    cta: "मुफ़्त ट्रायल शुरू करें →",
    email: "हमें ईमेल करें",
    whatsapp: "WhatsApp पर बात करें",
    photoAlt: "आधुनिक फ़ार्मेसी काउंटर पर काम करती फ़ार्मासिस्ट और व्यवस्थित स्टोर",
  },
  footer: {
    tagline: "अपना मेडिकल स्टोर एक ही स्क्रीन से चलाएँ। भारतीय फ़ार्मेसी के लिए बिलिंग, स्टॉक, एक्सपायरी, उधार और GST।",
    product: "प्रोडक्ट",
    helpLegal: "मदद और क़ानूनी",
    terms: "सेवा की शर्तें",
    privacy: "गोपनीयता नीति",
    helpFaq: "मदद और सवाल-जवाब",
    contact: "संपर्क",
    whatsappUs: "WhatsApp करें",
    copyright: "RxSync। भारतीय मेडिकल स्टोर के लिए प्यार से बना।",
    made: "भारत के फ़ार्मासिस्टों के लिए",
  },
};

const mr: LandingCopy = {
  extra: {
    liveCounter: "लाइव्ह काउंटर",
    voice: "व्हॉइस इनपुट · EN / हिं / मरा",
    oldTag: "जुनी पद्धत",
    newTag: "RxSync सह",
    fefoBanner: "FEFO: Augmentin साठी सर्वात आधी एक्स्पायर होणारी बॅच K891 (08/27) आपोआप निवडली",
    taxInvoice: "टॅक्स इन्व्हॉइस",
    invItem: "आयटम (HSN)",
    invBatch: "बॅच",
    invQty: "प्रमाण",
    invAmount: "रक्कम",
    freeQty: "1+1 फ्री",
    upiQr: "UPI QR",
    totalBill: "एकूण बिल",
    formats: "A4 शीट आणि 80mm थर्मल पावती",
    gstLine: "प्रत्येक ओळीवर GST चा हिशोब",
    ledgerHistory: "अलीकडील खाते",
    creditLine: "प्रत्येक ग्राहकाची उधारी मर्यादा",
    ledgerBadge: "रनिंग बॅलन्स",
    radarSub: "आधी एक्स्पायर, आधी विक्री",
    nearExpiry: "2 लवकरच एक्स्पायर",
    expiryLine: "काउंटरवर सर्वात आधी एक्स्पायर होणारी बॅच निवडली जाते",
    expiryBadge: "एक्स्पायरी सूचना",
    freeTag: "+1 फ्री",
    waMessage: "नमस्कार रमेश जी, महालक्ष्मी मेडिकलमध्ये तुमची उधारी ₹4,260 बाकी आहे. मागील पेमेंट: 02 ऑक्टोबरला ₹1,000. धन्यवाद!",
    waSent: "हाच मेसेज तयार करून WhatsApp उघडते",
    voucherTitle: "जमा पावती (पेमेंट पावती)",
    voucherReceived: "रमेश पाटील यांच्याकडून मिळाले: ₹1,000 (रोख / UPI)",
    voucherBalance: "पेमेंटनंतर बाकी: ₹4,260",
    sampleNote: "नमुना प्रीव्ह्यू",
  },
  nav: { features: "वैशिष्ट्ये", demo: "लाइव्ह डेमो", howItWorks: "कसे काम करते", pricing: "किंमत", faq: "प्रश्नोत्तरे", windowsApp: "Windows ॲप" },
  login: "लॉग इन",
  startTrial: "मोफत ट्रायल सुरू करा",
  menu: {
    open: "मेनू उघडा",
    tagline: "भारतीय मेडिकल स्टोअरसाठी बिलिंग, स्टॉक, एक्स्पायरी, उधारी आणि GST",
    support: "सपोर्ट",
    whatsapp: "WhatsApp",
  },
  wa: {
    chat: "WhatsApp वर आमच्याशी बोला",
    talk: "आधी बोलायचे आहे? WhatsApp वर आमच्याशी चॅट करा",
    ask: "WhatsApp वर विचारा",
    msgGeneral: "नमस्कार, मला RxSync बद्दल अधिक माहिती हवी आहे.",
    msgDemo: "नमस्कार, माझे मेडिकल स्टोअर आहे आणि मला RxSync चा एक छोटा डेमो हवा आहे.",
    msgPricing: "नमस्कार, मला RxSync च्या किमतीबद्दल एक प्रश्न आहे.",
    msgFaq: "नमस्कार, मला RxSync बद्दल एक प्रश्न आहे.",
  },
  hero: {
    chip: "14 दिवस मोफत ट्रायल · कार्ड नको",
    priceLine: `ट्रायलनंतर प्लॅन सुमारे ${inr(Math.min(Math.round(PLAN_PRICE["6m"] / 6), Math.round(PLAN_PRICE["12m"] / 12)))} दरमहा पडतो. सुरू करण्यासाठी कार्ड नको.`,
    title: "तुमचे मेडिकल स्टोअर एकाच स्क्रीनवरून चालवा.",
    sub: "भारतीय फार्मसीसाठी बिलिंग, स्टॉक, एक्स्पायरी, उधारी आणि GST इन्व्हॉइस — काउंटरवर वेगवान, मालकासाठी स्पष्ट, इंग्रजी, हिंदी आणि मराठीत.",
    cta: "14 दिवसांचा मोफत ट्रायल सुरू करा →",
    demo: "बिलिंग कसे चालते ते पहा",
    ticks: ["वेबसाइट + Windows ॲप", "काही मिनिटांत सेटअप", "तुमचा डेटा खाजगी राहतो"],
    slides: [
      {
        id: "pos-billing",
        icon: "pos",
        src: "/landing/scenarios/pos-billing.jpg",
        tabletSrc: "/landing/scenarios/pos-billing-tablet.jpg",
        mobileSrc: "/landing/scenarios/pos-billing-mobile.jpg",
        alt: "मेडिकल स्टोअर काउंटरवर औषधाची स्ट्रिप स्कॅन करणारी महिला फार्मासिस्ट, लॅपटॉपवर RxSync बिलिंग स्क्रीन उघडलेली",
        tabLabel: "काउंटर बिलिंग",
        badge: "लाइव्ह POS काउंटर",
        cardTitle: "बिल #INV-0142 · ₹1,240",
        cardSub: "UPI ने भरले · GST इन्व्हॉइस तयार",
        cardTone: "success",
      },
      {
        id: "bill-scan",
        icon: "scan",
        src: "/landing/scenarios/bill-scan.jpg",
        tabletSrc: "/landing/scenarios/bill-scan-tablet.jpg",
        mobileSrc: "/landing/scenarios/bill-scan-mobile.jpg",
        alt: "सप्लायरचे खरेदी बिल स्मार्टफोनने स्कॅन करणारे फार्मसी मॅनेजर, जवळ औषधांचे बॉक्स आणि RxSync स्टॉक स्क्रीन",
        tabLabel: "बिल स्कॅन व स्टॉक",
        badge: "परचेस बिल स्कॅन",
        cardTitle: "सप्लायर बिल · 42 आयटम वाचले",
        cardSub: "बॅच, MRP आणि स्टॉक अपडेट",
        cardTone: "primary",
      },
      {
        id: "expiry-fefo",
        icon: "expiry",
        src: "/landing/scenarios/expiry-fefo.jpg",
        tabletSrc: "/landing/scenarios/expiry-fefo-tablet.jpg",
        mobileSrc: "/landing/scenarios/expiry-fefo-mobile.jpg",
        alt: "कॉटन साडी व पांढऱ्या कोटमध्ये शेल्फवर औषधांची एक्स्पायरी तपासणारी महिला फार्मासिस्ट, हातातील टॅबलेटवर RxSync एक्स्पायरी अलर्ट",
        tabLabel: "एक्स्पायरी व FEFO",
        badge: "शेल्फ एक्स्पायरी अलर्ट",
        cardTitle: "3 औषधे एक्स्पायर होणार",
        cardSub: "याच महिन्यात डिस्ट्रिब्युटरला परत करा",
        cardTone: "warning",
      },
      {
        id: "udhaar-whatsapp",
        icon: "udhaar",
        src: "/landing/scenarios/udhaar-whatsapp.jpg",
        tabletSrc: "/landing/scenarios/udhaar-whatsapp-tablet.jpg",
        mobileSrc: "/landing/scenarios/udhaar-whatsapp-mobile.jpg",
        alt: "काउंटरवर ग्राहकास औषध देणारे हसतमुख मेडिकल स्टोअर मालक आणि फोनवर WhatsApp पावती",
        tabLabel: "उधारी व WhatsApp",
        badge: "उधारी आणि ग्राहक सेवा",
        cardTitle: "रमेश पाटील · ₹4,260 बाकी",
        cardSub: "WhatsApp पावती व UPI लिंक पाठवली",
        cardTone: "success",
      },
      {
        id: "owner-insights",
        icon: "insights",
        src: "/landing/scenarios/owner-insights.jpg",
        tabletSrc: "/landing/scenarios/owner-insights-tablet.jpg",
        mobileSrc: "/landing/scenarios/owner-insights-mobile.jpg",
        alt: "संध्याकाळी चहासोबत लॅपटॉपवर RxSync चा दैनिक विक्री व GST सारांश पाहणारी महिला मेडिकल स्टोअर मालक",
        tabLabel: "मालक रिपोर्ट व GST",
        badge: "दैनिक सारांश व GST",
        cardTitle: "आजची विक्री · ₹38,450",
        cardSub: "GSTR-1 रिपोर्ट व Windows ॲप सिंक",
        cardTone: "primary",
      },
    ],
    carouselControls: {
      regionLabel: "RxSync फार्मसी प्रसंग",
      previous: "मागील प्रसंग",
      next: "पुढील प्रसंग",
      pause: "स्लाइडशो थांबवा",
      play: "स्लाइडशो सुरू करा",
      slideOf: "प्रसंग {n} / {total}",
    },
  },
  stats: {
    eyebrow: "भारतीय मेडिकल स्टोअरसाठी बनवलेले",
    items: [
      ["2", "कामाचे दोन मार्ग: वेबसाइट आणि Windows ॲप"],
      ["3", "भाषा: English, हिंदी, मराठी"],
      ["0", "उधारीसाठी वह्यांची गरज"],
      ["GST", "इन्व्हॉइस आणि क्रेडिट नोट आधीच आहेत"],
    ],
  },
  problems: {
    eyebrow: "आधुनिक केमिस्ट",
    title: "केमिस्ट वही का सोडत आहेत",
    items: [
      { before: "धूळ खाणाऱ्या रॅकवर एक्स्पायर औषधे खूप उशिरा सापडतात.", after: "नुकसान होण्याआधी लवकर एक्स्पायर होणाऱ्या आणि कमी स्टॉकच्या याद्या." },
      { before: "उधारी सुट्या वह्यांत लिहिली, थकबाकी विसरली.", after: "प्रत्येक ग्राहकाची उधारी, भरणा आणि UPI पेमेंट लिंक एका स्पष्ट खात्यात." },
      { before: "GST इन्व्हॉइस आणि रिटर्न हाताने काढणे.", after: "GST इन्व्हॉइस, क्रेडिट नोट आणि GSTR साठी तयार रिपोर्ट, आधीच आहेत." },
    ],
  },
  demo: {
    tabs: {
      pos: "काउंटर बिलिंग",
      invoice: "GST इन्व्हॉइस आणि QR",
      udhaar: "उधारी खाते",
      expiry: "एक्स्पायरी आणि परतावा",
    },
    window: "बिलिंग · क्विक सेल",
    keys: ["F2 शोधा", "Alt+H होल्ड", "F8 चेकआउट"],
    scanOrType: "स्कॅन करा किंवा टाइप करा",
    head: ["औषध", "बॅच", "एक्स्प.", "MRP", "प्रमाण", "सूट", "एकूण"],
    exp: "एक्स्प.",
    off: "सूट",
    mrp: "MRP",
    qty: "प्रमाण",
    grandTotal: "एकूण रक्कम (GST सह)",
    pay: ["रोख", "UPI QR", "कार्ड", "उधारी"],
    eyebrow: "काउंटरवर वेग",
    title: "स्कॅन करा किंवा शोधा, बॅच निवडा, झाले.",
    text: "RxSync सर्वात आधी एक्स्पायर होणारी बॅच (FEFO) निवडते, सूट आणि फ्री आयटम लावते, आणि GST काढून देते.",
    ticks: [
      "USB स्कॅनर किंवा फोन कॅमेऱ्याने बारकोड स्कॅन",
      "कीबोर्ड शॉर्टकट, म्हणजे हात कीबोर्डपासून हलत नाहीत",
      "गर्दीत बिल होल्ड करा आणि पुढचा ग्राहक सांभाळा",
      "रोख, UPI, कार्ड घ्या किंवा उधारीत टाका",
    ],
    cta: "वेगवान बिलिंग मोफत वापरून पहा →",
    tabInfo: {
      pos: {
        title: "स्कॅन करा किंवा शोधा, बॅच निवडा, झाले.",
        text: "RxSync सर्वात आधी एक्स्पायर होणारी बॅच (FEFO) निवडते, सूट आणि फ्री आयटम लावते, आणि GST काढून देते.",
        ticks: [
          "USB स्कॅनर किंवा फोन कॅमेऱ्याने बारकोड स्कॅन",
          "कीबोर्ड शॉर्टकट, म्हणजे हात कीबोर्डपासून हलत नाहीत",
          "गर्दीत बिल होल्ड करा आणि पुढचा ग्राहक सांभाळा",
          "रोख, UPI, कार्ड घ्या किंवा उधारीत टाका",
        ],
        cta: "वेगवान बिलिंग मोफत वापरून पहा →",
      },
      invoice: {
        title: "तात्काळ UPI QR सह GST इन्व्हॉइस",
        text: "ड्रग लायसन्स क्रमांक, HSN कोड आणि आपोआप तयार होणाऱ्या UPI QR सह कायदेशीर A4 आणि 80mm थर्मल पावत्या मिळवा.",
        ticks: [
          "औषधांचे 0%, 5% आणि 18% GST स्लॅब आपोआप मोजते",
          "साध्या A4 किंवा 3-इंच थर्मल प्रिंटरवर सहज प्रिंटिंग",
          "बिलाच्या अचूक रकमेसह डायनॅमिक UPI QR",
          "प्रत्येक बिलावर तुमचा औषध परवाना क्रमांक आणि GSTIN",
        ],
        cta: "GST इन्व्हॉइसिंग पहा →",
      },
      udhaar: {
        title: "WhatsApp सह सुरक्षित उधारी खाते",
        text: "जुनी वही बाजूला ठेवा आणि प्रत्येक ग्राहकाचे अचूक खाते ठेवा. तात्पुरते पेमेंट नोंदवा, जमा पावती द्या आणि WhatsApp वर पाठवा.",
        ticks: [
          "प्रत्येक ग्राहकासाठी ऑटोमॅटिक रनिंग बॅलन्स लेजर",
          "एका क्लिकमध्ये WhatsApp वर बिल आणि खात्याचा हिशोब पाठवा",
          "पेमेंट पावती व्हाऊचर (जमा पावती) प्रिंट करा",
          "थकबाकी टाळण्यासाठी उधारी मर्यादा (क्रेडिट लिमिट) निश्चित करा",
        ],
        cta: "उधारी खाते समजून घ्या →",
      },
      expiry: {
        title: "मुदत संपणाऱ्या औषधांचे नुकसान टाळा",
        text: "RxSync बिलिंगच्या वेळी FEFO लागू करते आणि आठवडे आधी सूचना देते, जेणेकरून न विकलेली औषधे वेळेत डिस्ट्रिब्युटरला परत करता येतील.",
        ticks: [
          "काउंटरवर सर्वात आधी एक्स्पायर होणारी बॅच आपोआप निवडली जाते",
          "रंगांवरून ओळख: लाल (<30 दिवस), पिवळा (<90 दिवस)",
          "परताव्यासाठी एक्स्पायरी यादी एका क्लिकमध्ये डाऊनलोड करा",
          "काउंटरवर एक्स्पायर झालेली औषधे विकली जाणे थांबवा",
        ],
        cta: "तुमचा स्टॉक सुरक्षित करा →",
      },
    },
    invoicePreview: {
      storeName: "महालक्ष्मी मेडिकल अँड जनरल स्टोअर्स",
      dlNo: "D.L. क्र: MH-TZ5-204910",
      gstin: "GSTIN: 27AABCM9821R1ZM",
      billTo: "रुग्ण: सुरेश पाटील",
      doctor: "डॉ. ए. के. जोशी",
      date: "12-ऑक्टो-2026",
      invNo: "INV-202610-0142",
      scanQr: "कोणत्याही UPI ॲपवरून ₹368.05 भरण्यासाठी स्कॅन करा",
      taxSummary: "करपात्र: ₹350.52 | CGST 2.5%: ₹8.76 | SGST 2.5%: ₹8.77",
    },
    udhaarPreview: {
      customer: "रमेश पाटील",
      phone: "+91 98220 44321",
      balance: "₹4,260",
      dueLabel: "एकूण उधारी बाकी",
      sendWhatsApp: "WhatsApp वर बिल व खाते पाठवा",
      printReceipt: "जमा पावती प्रिंट करा",
      history: [
        ["10 ऑक्टो", "बिल #INV-0891 (Augmentin, Shelcal)", "+₹650"],
        ["02 ऑक्टो", "मिळालेली रक्कम · Cash / UPI GPay", "-₹1,000"],
        ["28 सप्टें", "बिल #INV-0764 (Pan 40, Dolo 650)", "+₹480"],
      ],
    },
    expiryPreview: {
      badge: "FEFO स्टॉक रडार",
      fefoNote: "बॅच K891 आधी एक्स्पायर होत असल्याने बिलिंगमध्ये आपोआप निवडली गेली.",
      returnCta: "डिस्ट्रिब्युटर परतावा तयार करा (क्रेडिट नोट)",
      returnDone: {
        title: "क्रेडिट नोट CN-0142 तयार झाली",
        rows: [
          ["डिस्ट्रिब्युटर", "श्री मेडिको डिस्ट्रिब्युटर्स"],
          ["आयटम", "Azithral 500mg · बॅच AZ-902"],
          ["प्रमाण", "8 स्ट्रिप्स"],
          ["क्रेडिट रक्कम", "₹1,184"],
        ],
        note: "हे नमुना प्रिव्ह्यू आहे. RxSync मध्ये हे सेव्ह होते, स्टॉक कमी करते आणि डिस्ट्रिब्युटरला देय रक्कम कमी करते.",
        hide: "प्रिव्ह्यू लपवा",
      },
      items: [
        ["Azithral 500mg", "बॅच AZ-902 · 8 स्ट्रिप्स", "18 दिवसांत एक्स्पायर", "urgent"],
        ["Combiflam Plus", "बॅच CF-411 · 14 स्ट्रिप्स", "55 दिवसांत एक्स्पायर", "warning"],
        ["Augmentin 625", "बॅच K891 · 22 स्ट्रिप्स", "ऑगस्ट 2027 एक्स्पायरी", "fefo"],
      ],
    },
  },
  features: {
    eyebrow: "सर्व काही एका ॲपमध्ये",
    title: "तुमच्या केमिस्ट दुकानाला जे हवे ते सर्व एका ठिकाणी",
    items: [
      { title: "वेगवान काउंटर बिलिंग", text: "काही अक्षरे टाइप करा किंवा बारकोड स्कॅन करा. सर्वात आधी एक्स्पायर होणारी बॅच आपोआप निवडली जाते." },
      { title: "GST इन्व्हॉइस आणि क्रेडिट नोट", text: "A4 आणि 80mm थर्मल प्रिंटिंग, HSN, CGST, SGST आणि IGST सह." },
      { title: "WhatsApp वर बिल", text: "इन्व्हॉइसमधूनच बिल PDF म्हणून WhatsApp वर पाठवा." },
      { title: "बिलावर UPI QR", text: "दुकानाचा UPI एकदा जोडा. ग्राहक बिल स्कॅन करून देय रक्कम भरू शकतात." },
      { title: "उधारी आणि पेमेंट लिंक", text: "प्रत्येक ग्राहकाची शिल्लक पहा, भरणा नोंदवा आणि पेमेंट लिंक पाठवा." },
      { title: "एक्स्पायरी आणि कमी स्टॉक अलर्ट", text: "काय लवकर एक्स्पायर होत आहे आणि काय कमी आहे ते पहा, म्हणजे वेळेत परत करता येईल किंवा मागवता येईल." },
      { title: "खरेदी आणि पुरवठादारांची देणी", text: "खरेदी बिले नोंदवा, स्टॉक अपडेट करा आणि प्रत्येक पुरवठादाराला किती देणे आहे ते पहा." },
      { title: "रिपोर्ट आणि Schedule H", text: "दैनिक वसुली, एकूण नफा, GST रिपोर्ट आणि Schedule H/H1 रजिस्टर." },
    ],
  },
  spotlights: [
    {
      eyebrow: "WhatsApp आणि पेमेंट",
      title: "बिल WhatsApp वर एका टॅपमध्ये पाठवा",
      text: "थर्मल पावत्या हरवण्याची कटकट नाही. दुकानाचे नाव, ड्रग लायसन्स नंबर आणि UPI QR (सेटिंग्जमध्ये एकदा जोडा) असलेले स्वच्छ PDF बिल पाठवा, म्हणजे ग्राहक घरून किंवा काउंटरवर पैसे भरू शकतात.",
      note: "QR मध्ये देय रक्कम आधीच भरलेली असते",
      alt: "दुकान मालक हसऱ्या ग्राहकाला फोनवर डिजिटल बिल दाखवत आहेत",
    },
    {
      eyebrow: "स्टॉक नियंत्रण",
      title: "एक्स्पायर झालेली पट्टी पुन्हा कधीच विकू नका",
      text: "RxSync सर्वात आधी एक्स्पायर होणारी बॅच (FEFO) सुचवते आणि लवकर एक्स्पायर होणाऱ्या स्टॉकची यादी दाखवते, म्हणजे न विकलेल्या पट्ट्या वेळेत स्टॉकिस्टला परत करता येतात.",
      note: "एक्स्पायर होणारा स्टॉक लवकर ओळखा",
      alt: "फार्मासिस्ट मांडलेल्या कपाटांसमोर टॅबलेटवर औषधांचा स्टॉक तपासत आहे",
    },
    {
      eyebrow: "नफा एका नजरेत",
      title: "दररोज संध्याकाळी चहा घेताना जाणून घ्या तुमचा नफा",
      text: "काउंटर बंद करताना स्पष्ट चित्र: रोख, UPI आणि कार्डची वसुली, एकूण नफा आणि पुरवठादारांची देणी, कॅल्क्युलेटरशिवाय.",
      note: "विक्री आणि टॉप सेलरसह दैनिक सारांश ईमेल सुरू करा",
      alt: "फार्मसी मालकीण लॅपटॉपवर विक्रीचा चार्ट पाहून हसत आहे, शेजारी चहाचा कप",
    },
  ],
  safety: {
    eyebrow: "पैशांच्या हिशेबासाठी सुरक्षित",
    title: "चुका होतात. तुमची नोंद बरोबर राहते.",
    sub: "दुरुस्तीनंतरही तुमचे आकडे गडबडत नाहीत.",
    items: [
      { title: "हिशेब बरोबर ठेवणारे बदल", text: "बिल किंवा भरणा बदला, की स्टॉक, GST आणि उधारी आपोआप पुन्हा काढली जाते." },
      { title: "प्रत्येक बदलाचा इतिहास", text: "बदलासाठी कारण द्यावे लागते आणि ते बिलाच्या इतिहासात व ॲक्टिव्हिटी लॉगमध्ये राहते." },
      { title: "योग्य माणसे, योग्य अधिकार", text: "बिले फक्त मालक आणि फार्मासिस्ट बदलू किंवा रद्द करू शकतात. काउंटर स्टाफ करू शकत नाही." },
      { title: "तुमच्या दुकानाचा डेटा तुमचाच", text: "प्रत्येक दुकानाचा डेटा इतर दुकानांपासून वेगळा ठेवला जातो, आणि फक्त तुमच्या टीमची खाती तुमचे दुकान वापरू शकतात." },
    ],
  },
  roles: {
    eyebrow: "टीमच्या भूमिका",
    title: "संपूर्ण टीमसाठी एक ॲप, प्रत्येक भूमिकेला योग्य अधिकार",
    note: "स्टाफ, फार्मासिस्ट आणि अकाउंटंट लॉगिन 12 महिन्यांच्या प्लॅनमध्ये मिळतात. प्रत्येक लॉगिन एका वेळी एका डिव्हाइसवर चालतो.",
    items: [
      { badge: "मालक", title: "दुकान मालक", text: "पूर्ण नियंत्रण: बिलिंग, स्टॉक, खरेदी, खर्च, नफा आणि टीम." },
      { badge: "फार्मासिस्ट", title: "फार्मासिस्ट", text: "बिलिंग, स्टॉक, खरेदी आणि बिल दुरुस्ती. खरेदी किंमत आणि नफा दिसतो." },
      { badge: "अकाउंट्स", title: "अकाउंटंट", text: "खर्च, पुरवठादार भरणा आणि रिपोर्ट, नफ्यासह." },
      { badge: "स्टाफ", title: "काउंटर स्टाफ", text: "बिलिंग, रिटर्न आणि ग्राहक भरणा. खरेदी किंमत आणि नफा लपलेले राहतात." },
    ],
  },
  assistant: {
    eyebrow: "बिल्ट-इन असिस्टंट",
    title: "RxSync ला तुमच्या भाषेत विचारा.",
    text: "स्टॉक, ग्राहकांची थकबाकी किंवा आजची विक्री याबद्दल लिहून किंवा बोलून विचारा — इंग्रजी, हिंदी किंवा मराठीत.",
    ticks: [
      "इंग्रजी, हिंदी किंवा मराठीत बोलून प्रश्न विचारा",
      "ग्राहकाची शिल्लक एका टॅपमध्ये WhatsApp वर पाठवा",
      "सरळ उत्तरे, हिशेबाची अवघड भाषा नाही",
    ],
    name: "RxSync असिस्टंट",
    share: "शिल्लक WhatsApp वर पाठवा",
    cashUpi: "रोख ₹14,200 · UPI ₹24,250",
  },
  steps: {
    eyebrow: "सोपी सुरुवात",
    title: "3 सोप्या पायऱ्यांत तुमच्या काउंटरवर सुरू",
    items: [
      { title: "एका मिनिटात साइन अप करा", text: "दुकानाचे नाव, तुमचे नाव आणि ईमेल टाका, मग ईमेलवर आलेला कोड पक्का करा. कार्ड नको." },
      { title: "तुमची औषधे जोडा", text: "तुमची Excel किंवा CSV यादी इम्पोर्ट करा, किंवा औषधे एक-एक करून जोडा." },
      { title: "बिलिंग सुरू करा", text: "पहिले औषध स्कॅन करा आणि थर्मल किंवा A4 प्रिंटरवर GST बिल काढा." },
    ],
    cta: "माझे दुकान तयार करा →",
  },
  desktop: {
    eyebrow: "वेबसाइट + Windows ॲप",
    title: "इंटरनेट गेलं? बिलिंग चालू ठेवा.",
    text: "दुकानाच्या कॉम्प्युटरवर RxSync इंस्टॉल करा. इंटरनेट बंद झालं तरी काउंटरवर बिलं बनत राहतात. बिलं कॉम्प्युटरमध्ये सुरक्षित राहतात आणि इंटरनेट परत आलं की आपोआप तुमच्या RxSync खात्यात जातात.",
    points: [
      "इंटरनेटशिवाय काउंटर बिलिंग",
      "इंटरनेट आलं की बिलं आपोआप पाठवली जातात",
      "दुकानाच्या पावती प्रिंटरवर प्रिंट",
      "वेबसाइटचाच लॉगिन, वेगळा खर्च नाही",
    ],
    cta: "Windows साठी डाउनलोड करा",
    meta: "Windows 10 / 11 · {size} MB · आवृत्ती {version}",
    note: "खरेदी, रिपोर्ट आणि सेटिंगसाठी इंटरनेट लागतं. ॲप एकदा इंटरनेटसह उघडा म्हणजे तुमची औषधं आणि स्टॉक कॉम्प्युटरमध्ये येईल.",
    heroLink: "Windows वरही: इंटरनेटशिवाय बिलिंग →",
    offline: "इंटरनेट नाही: बिलं कॉम्प्युटरमध्ये सुरक्षित",
    backOnline: "इंटरनेट परत: 3 बिलं पाठवली",
  },
  switching: {
    eyebrow: "बदलणे सोपे आहे",
    title: "तुम्ही Marg, Busy किंवा दुसरे सॉफ्टवेअर वापरता का?",
    sub: "तुम्हाला शून्यापासून सुरुवात करावी लागत नाही. तुमच्या याद्या सोबत आणा आणि मोफत ट्रायलमध्ये दोन्ही सोबत चालवून पहा.",
    items: [
      { title: "जुन्या सॉफ्टवेअरमधून काढा", text: "तुमची औषधे, ग्राहक आणि पुरवठादारांची यादी Excel किंवा CSV फाइलमध्ये सेव्ह करा. एक्सपोर्ट किंवा रिपोर्ट-टू-Excel पर्याय शोधा." },
      { title: "RxSync मध्ये अपलोड करा", text: "RxSync कॉलम आपोआप जुळवते आणि काहीही सेव्ह करण्यापूर्वी काय इम्पोर्ट होणार ते दाखवते. पुरवठादाराची बिले देखील Excel मधून येऊ शकतात." },
      { title: "तपासा, मग तयार झाल्यावर बदला", text: "14 दिवसांच्या ट्रायलमध्ये काही दिवस दोन्हीमध्ये बिल करा. सोयीचे वाटले की पूर्णपणे बदला." },
    ],
    bringsTitle: "काय सोबत येते",
    brings: ["औषधे आणि सुरुवातीचा साठा","ग्राहक आणि उधार बाकी","पुरवठादार","पुरवठादाराची बिले"],
    reassure: "इम्पोर्ट फक्त तुमची फाइल वाचते. तुमच्या जुन्या सॉफ्टवेअरमध्ये काहीही बदलत नाही.",
    guide: "पूर्ण मार्गदर्शक वाचा: काय तुलना करावी आणि कसे बदलावे",
    note: "एक्सपोर्ट कसे करायचे माहीत नाही? आम्हाला मेसेज करा, आम्ही मदत करू.",
    cta: "मोफत ट्रायल सुरू करा",
    help: "WhatsApp वर विचारा",
    msg: "नमस्कार RxSync, मी दुसरे बिलिंग सॉफ्टवेअर वापरतो/वापरते आणि माझा डेटा आणायचा आहे. तुम्ही मदत करू शकता का?",
  },
  compare: {
    eyebrow: "आधी आणि आता",
    title: "तुमच्या काउंटरवर चांगला बदल",
    oldWay: "वही आणि कॅल्क्युलेटर",
    oldShort: "जुनी पद्धत",
    withRx: "RxSync सह",
    rows: [
      ["संध्याकाळी डॉक्टरांच्या वेळेत लांब रांगा", "बारकोड स्कॅन आणि झटपट शोधाने वेगवान बिलिंग"],
      ["ग्राहकाने विचारल्यावर औषध एक्स्पायर असल्याचे कळते", "डॅशबोर्डवर लवकर एक्स्पायर होणाऱ्या आणि कमी स्टॉकच्या याद्या"],
      ["जुन्या वह्यांत हरवलेली उधारी", "WhatsApp पेमेंट लिंकसह स्पष्ट उधारी खाते"],
      ["महिन्याच्या शेवटी GST चा ताण", "GST इन्व्हॉइस, क्रेडिट नोट आणि GST रिपोर्ट तयार"],
    ],
  },
  pricing: {
    eyebrow: "किंमत",
    title: "सरळ किंमत, कोणतेही आश्चर्य नाही",
    sub: "14 दिवस प्रत्येक सुविधा मोफत वापरून पहा, कार्ड नको. मग 6 किंवा 12 महिने निवडा. सॉफ्टवेअर दोन्हीत सारखेच आहे.",
    trial: {
      title: "14 दिवसांचा मोफत ट्रायल",
      sub: "निर्णय घेण्याआधी तुमच्या काउंटरवर सर्व काही वापरा.",
      per: " / 14 दिवस",
      items: ["प्रत्येक सुविधा समाविष्ट", "कार्ड किंवा पेमेंट तपशील नाही", "ट्रायलमध्ये स्टाफ लॉगिन समाविष्ट", "थांबायचे ठरवले तरी नोंद सुरक्षित राहते"],
      cta: "मोफत ट्रायल सुरू करा",
    },
    plans: {
      best: "चांगली व्हॅल्यू",
      save: `6 महिन्यांच्या दोन प्लॅनपेक्षा ${inr(YEARLY_SAVING)} कमी`,
      sixMonth: {
        title: "6 महिने",
        sub: "सुरुवात करण्याचा चांगला मार्ग.",
        price: inr(PLAN_PRICE["6m"]),
        per: "",
        tax: `6 महिन्यांसाठी एकदाच पेमेंट`,
        monthly: `सरासरी ${inr(Math.round(PLAN_PRICE["6m"] / 6))} प्रति महिना`,
        items: ["प्रत्येक सुविधा समाविष्ट", "एका वेळी 1 कॉम्प्युटर + 1 फोन किंवा टॅबलेट", "फक्त मालकाचा लॉगिन"],
        cta: "6 महिने निवडा",
      },
      yearly: {
        title: "12 महिने",
        sub: "रोज RxSync वर चालणाऱ्या काउंटरसाठी.",
        price: inr(PLAN_PRICE["12m"]),
        per: "",
        tax: `12 महिन्यांसाठी एकदाच पेमेंट`,
        monthly: `सरासरी ${inr(Math.round(PLAN_PRICE["12m"] / 12))} प्रति महिना`,
        items: ["प्रत्येक सुविधा समाविष्ट", "एका वेळी 2 कॉम्प्युटर + 1 फोन किंवा टॅबलेट", "स्टाफ, फार्मासिस्ट आणि अकाउंटंट लॉगिन"],
        cta: "12 महिने निवडा",
      },
      sameTitle: "प्रत्येक प्लॅनमध्ये समाविष्ट",
      sameItems: [
        "बारकोड स्कॅनिंगसह बिलिंग",
        "बॅच आणि एक्स्पायरी अलर्टसह स्टॉक (FEFO)",
        "GST इन्व्हॉइस, रिटर्न आणि क्रेडिट नोट",
        "उधारी खाते आणि सप्लायर पेमेंट",
        "WhatsApp PDF बिल आणि UPI QR",
        "दैनिक सारांश ईमेल",
        "English, हिंदी आणि मराठी",
      ],
      diffTitle: "प्लॅनमध्ये फरक कुठे आहे",
      diffHead: ["", "6 महिने", "12 महिने"],
      diffRows: [
        ["एकाच वेळी साइन इन मालकाचा लॉगिन", "1 कॉम्प्युटर + 1 फोन किंवा टॅबलेट", "2 कॉम्प्युटर + 1 फोन किंवा टॅबलेट"],
        ["स्टाफ, फार्मासिस्ट आणि अकाउंटंट लॉगिन", "समाविष्ट नाही", "समाविष्ट, प्रत्येकी एका डिव्हाइसवर"],
      ],
      trust: [
        { title: "सुरुवात करण्यासाठी कार्ड नको", text: "14 दिवसांच्या ट्रायलमध्ये कोणतेही पेमेंट तपशील मागितले जात नाहीत." },
        { title: "प्लॅन संपण्याआधी सूचना", text: "संपण्याआधी आम्ही ईमेल करतो, आणि त्यानंतरही 7 दिवस बिलिंग चालू राहते." },
        { title: "प्रत्येक पेमेंटची पावती", text: "सेटिंग्ज → Plan & Billing मधून कधीही उघडा." },
        { title: "तुमची नोंद तुमचीच राहते", text: "प्लॅन संपला तरी तुमची बिले, स्टॉक आणि उधारी सुरक्षित राहतात." },
      ],
      howTo: "प्लॅन सुरू करण्यासाठी आम्हाला ईमेल किंवा मेसेज करा. आम्ही UPI किंवा बँक ट्रान्सफरने तुमचे पेमेंट खात्री करतो, प्लॅन चालू करतो आणि पावती पाठवतो.",
      gstNote: "ही अंतिम किंमत आहे. सध्या GST आकारला जात नाही.",
    },
    questions: "प्लॅनबद्दल प्रश्न? ईमेल करा",
  },
  faq: {
    eyebrow: "नेहमीचे प्रश्न",
    title: "वारंवार विचारले जाणारे प्रश्न",
    items: [
      {
        q: "मला नवीन कॉम्प्युटर किंवा बारकोड स्कॅनर लागेल का?",
        a: "नाही. RxSync कोणत्याही कॉम्प्युटर, लॅपटॉप, टॅबलेट किंवा फोनच्या ब्राउझरमध्ये चालते. USB बारकोड स्कॅनर कीबोर्डसारखा चालतो, फोन कॅमेऱ्याने स्कॅन करता येते, आणि बिले ब्राउझरमधून A4 किंवा 80mm पावती प्रिंटरवर निघतात. काउंटर कॉम्प्युटरसाठी मोफत Windows ॲपही आहे.",
      },
      {
        q: "RxSync इंटरनेटशिवाय चालतं का?",
        a: "हो, काउंटर कॉम्प्युटरवरील मोफत Windows ॲपसोबत: इंटरनेट बंद झालं तरी बिलिंग चालू राहतं. बिलं कॉम्प्युटरमध्ये सेव्ह होतात आणि इंटरनेट आलं की आपोआप तुमच्या खात्यात जातात. खरेदी, रिपोर्ट आणि सेटिंगसाठी इंटरनेट लागतं, आणि वेबसाइटसाठीही.",
      },
      {
        q: "हे हिंदी आणि मराठीत चालते का?",
        a: "हो. ॲप एका टॅपमध्ये हिंदी किंवा मराठीत बदला. असिस्टंटही तिन्ही भाषांतील प्रश्न समजतो.",
      },
      {
        q: "माझी सध्याची औषधांची यादी इम्पोर्ट करता येते का?",
        a: "हो. तुमची Excel किंवा CSV फाइल अपलोड करा आणि RxSync कॉलम जुळवून देते. औषधे एक-एक करूनही जोडता येतात.",
      },
      {
        q: "तुम्ही Marg, Busy किंवा दुसरे बिलिंग सॉफ्टवेअर वापरता का?",
        a: "जुन्या सॉफ्टवेअरमधून औषधे, ग्राहक आणि पुरवठादारांची यादी Excel मध्ये काढा आणि RxSync मध्ये अपलोड करा. पुरवठादाराचे बिलही Excel मधून खरेदी म्हणून अपलोड करता येते. बदलण्यापूर्वी मोफत ट्रायलमध्ये दोन्ही सोबत चालवून पहा.",
      },
      {
        q: "हे GST आणि Schedule H औषधे सांभाळते का?",
        a: "हो. HSN कोड, 0/5/18% GST स्लॅब, CGST/SGST/IGST, क्रेडिट नोट आणि Schedule H/H1 रजिस्टर आधीच आहेत.",
      },
      {
        q: "थर्मल पावती प्रिंटरवर प्रिंट करता येते का?",
        a: "हो. 80mm थर्मल पावत्या किंवा A4 इन्व्हॉइस थेट ब्राउझरमधून प्रिंट करा, किंवा बिल PDF म्हणून WhatsApp वर पाठवा.",
      },
      {
        q: "माझ्या दुकानाचा डेटा खाजगी आहे का?",
        a: "हो. प्रत्येक दुकानाचा डेटा इतर दुकानांपासून वेगळा ठेवला जातो, आणि बिलातील बदल कारणासह नोंदवले जातात. RxSync चालण्यासाठी इंटरनेट लागते.",
      },
      {
        q: "मी RxSync एकापेक्षा जास्त डिव्हाइसवर वापरू शकतो/शकते का?",
        a: "हो. 6 महिन्यांच्या प्लॅनमध्ये तुमचा लॉगिन एकाच वेळी 1 कॉम्प्युटर आणि 1 फोन किंवा टॅबलेटवर चालतो. 12 महिन्यांच्या प्लॅनमध्ये 2 कॉम्प्युटर आणि 1 फोन किंवा टॅबलेट. मर्यादा भरलेली असताना तुम्ही साइन इन केल्यास, RxSync दुसरे सेशन संपवायचे का ते विचारते.",
      },
      {
        q: "माझ्या स्टाफला स्वतःचे लॉगिन मिळू शकतात का?",
        a: "हो, 12 महिन्यांच्या प्लॅनमध्ये. तुमचे फार्मासिस्ट, अकाउंटंट आणि काउंटर स्टाफ योग्य अ‍ॅक्सेससह जोडा; प्रत्येक स्टाफ लॉगिन एका वेळी एका डिव्हाइसवर चालतो. 6 महिन्यांचा प्लॅन फक्त मालकाच्या लॉगिनसाठी आहे.",
      },
    ],
    morePre: "आणखी उत्तरे",
    moreLink: "प्रश्नोत्तरे पान",
  },
  final: {
    chip: "14 दिवस मोफत ट्रायल · कार्ड नको",
    title: "तुमच्या काउंटरला 14 दिवस द्या. तुम्ही परत वहीकडे जाणार नाही.",
    text: "काही मिनिटांत तुमचे दुकान सेट करा आणि बिलिंग, स्टॉक व उधारी एकाच स्क्रीनवरून चालवा, वेबसाइटवर किंवा Windows ॲपमध्ये.",
    cta: "मोफत ट्रायल सुरू करा →",
    email: "आम्हाला ईमेल करा",
    whatsapp: "WhatsApp वर बोला",
    photoAlt: "आधुनिक फार्मसी काउंटरवर काम करणारी फार्मासिस्ट आणि व्यवस्थित स्टोअर",
  },
  footer: {
    tagline: "तुमचे मेडिकल स्टोअर एकाच स्क्रीनवरून चालवा. भारतीय फार्मसीसाठी बिलिंग, स्टॉक, एक्स्पायरी, उधारी आणि GST.",
    product: "प्रॉडक्ट",
    helpLegal: "मदत आणि कायदेशीर",
    terms: "सेवेच्या अटी",
    privacy: "गोपनीयता धोरण",
    helpFaq: "मदत आणि प्रश्नोत्तरे",
    contact: "संपर्क",
    whatsappUs: "WhatsApp करा",
    copyright: "RxSync. भारतीय मेडिकल स्टोअरसाठी प्रेमाने बनवलेले.",
    made: "भारतातील फार्मासिस्टसाठी",
  },
};

const copy: Record<Locale, LandingCopy> = { en, hi, mr };

export function getLandingCopy(locale: string): LandingCopy {
  return copy[locale as Locale] ?? en;
}
