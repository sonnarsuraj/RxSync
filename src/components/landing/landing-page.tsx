import Image from "next/image";
import Link from "next/link";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import {
  AlertTriangle,
  ArrowDown,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  History,
  Landmark,
  Lock,
  Mail,
  MessageCircle,
  Mic,
  Pill,
  PlayCircle,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Store,
  Stethoscope,
  TimerReset,
  Truck,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { cn } from "@/lib/utils";

// Home page, built from the Google Stitch "Apothecary Editorial" design
// (stitch_rxsync_pharmacy_saas_landing/). Copy is limited to what RxSync
// actually does — the Stitch draft invented customer counts, savings figures,
// certifications, a medicine database, offline mode and testimonials, none of
// which are shown here.

// ---------------------------------------------------------------------------
// Business settings — edit here.
// ---------------------------------------------------------------------------
/**
 * Paid-plan price. Null until the price is decided — the pricing card then
 * says "Coming soon" instead. Set both (e.g. "₹799", "₹7,999") to show them.
 */
const PRO_PRICE_MONTHLY: string | null = null;
const PRO_PRICE_YEARLY: string | null = null;
const SUPPORT_EMAIL = "support.rxsync@gmail.com";
/** Set to a real number, e.g. "919800000000", to show WhatsApp buttons. */
const WHATSAPP_NUMBER: string | null = null;
/** Real customer quotes only. The section stays hidden while this is empty. */
const TESTIMONIALS: { quote: string; name: string; store: string }[] = [];

const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

const NAV = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

const contactHref = WHATSAPP_NUMBER
  ? `https://wa.me/${WHATSAPP_NUMBER}`
  : `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("RxSync enquiry")}`;

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------
const primaryCta =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-7 py-4 text-sm font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] transition-all hover:brightness-105 active:translate-y-px active:shadow-[0_1px_0_var(--primary-shadow)]";

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("block text-[11px] font-bold uppercase tracking-[0.12em] text-primary", className)}>
      {children}
    </span>
  );
}

function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto mb-12 max-w-2xl text-center sm:mb-14">
      <Eyebrow className="mb-2">{eyebrow}</Eyebrow>
      <h2 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
        {title}
      </h2>
      {sub ? <p className="mt-3 text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Tick({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span className="text-sm font-medium text-foreground">{children}</span>
    </li>
  );
}

function Photo({
  src,
  alt,
  height = 382,
  className,
  eager = false,
}: {
  src: string;
  alt: string;
  height?: number;
  className?: string;
  eager?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-lg">
      <Image
        src={src}
        alt={alt}
        width={512}
        height={height}
        sizes="(min-width: 1024px) 560px, 100vw"
        className={cn("w-full object-cover", className)}
        {...(eager ? { fetchPriority: "high" as const, loading: "eager" as const } : {})}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------
const PROBLEMS = [
  {
    icon: Pill,
    tone: "warning",
    before: "Expired medicines found too late on dusty racks.",
    after: "Expiring-soon and low-stock lists before they cost you money.",
  },
  {
    icon: BookOpen,
    tone: "neutral",
    before: "Udhaar written in loose notebooks, dues forgotten.",
    after: "Every customer's Udhaar, payments and UPI pay links in one clear ledger.",
  },
  {
    icon: Calculator,
    tone: "neutral",
    before: "GST invoices and returns worked out by hand.",
    after: "GST invoices, credit notes and GSTR-ready reports, built in.",
  },
] as const;

const FEATURES = [
  { icon: Zap, title: "Fast counter billing", text: "Type a few letters or scan the barcode. The earliest-expiring batch is picked for you." },
  { icon: Receipt, title: "GST invoices & credit notes", text: "A4 and 80mm thermal printing with HSN, CGST, SGST and IGST." },
  { icon: Smartphone, title: "Bills on WhatsApp", text: "Share the bill as a PDF on WhatsApp, straight from the invoice." },
  { icon: QrCode, title: "UPI QR on your bills", text: "Add your shop's UPI once. Customers scan the bill and pay the amount due." },
  { icon: Landmark, title: "Udhaar & payment links", text: "Track each customer's balance, record payments and send a link to pay." },
  { icon: TimerReset, title: "Expiry & low-stock alerts", text: "See what is expiring soon and what is running low, so you return or reorder in time." },
  { icon: Truck, title: "Purchases & supplier dues", text: "Enter purchase bills, update stock and track what you owe each supplier." },
  { icon: BarChart3, title: "Reports & Schedule H", text: "Daily collection, gross profit, GST reports and the Schedule H/H1 register." },
];

const SAFETY = [
  { icon: RefreshCw, title: "Edits that keep the numbers right", text: "Edit a bill or a payment and stock, GST and Udhaar are recalculated for you." },
  { icon: History, title: "Every change has a history", text: "Changes need a reason and are kept in the bill's history and the activity log." },
  { icon: ShieldCheck, title: "The right people, the right access", text: "Only owners and pharmacists can edit or cancel bills. Counter staff can't." },
  { icon: Lock, title: "Your store's data stays yours", text: "Each store's data is kept separate from every other store, and only your team's accounts can use your store." },
];

const ROLES = [
  { icon: Store, badge: "Owner", title: "Store owner", text: "Full control: billing, stock, purchases, expenses, profit and the team." },
  { icon: Stethoscope, badge: "Pharmacist", title: "Pharmacist", text: "Billing, stock, purchases and bill corrections. Sees purchase costs and profit." },
  { icon: Landmark, badge: "Accounts", title: "Accountant", text: "Expenses, supplier payments and reports, including profit." },
  { icon: UserRound, badge: "Staff", title: "Counter staff", text: "Billing, returns and customer payments. Purchase costs and profit stay hidden." },
];

const STEPS = [
  { title: "Sign up in a minute", text: "Enter your store name, your name and your email, then confirm the code we email you. No card needed." },
  { title: "Add your medicines", text: "Import your Excel or CSV list, or add medicines one by one." },
  { title: "Start billing", text: "Scan your first medicine and print a GST bill on a thermal or A4 printer." },
];

const COMPARE = [
  ["Slow queues during evening doctor hours", "Fast billing with barcode scan and instant search"],
  ["Expired medicines found when a customer asks", "Expiring-soon and low-stock lists on your dashboard"],
  ["Udhaar lost in old diaries", "A clear Udhaar ledger with WhatsApp payment links"],
  ["Stressful month-end GST work", "GST invoices, credit notes and GST reports ready"],
];

const FAQ = [
  {
    q: "Do I need a new computer or barcode scanner?",
    a: "No. RxSync runs in the browser on any computer, laptop, tablet or phone. A USB barcode scanner works like a keyboard, phones can scan with the camera, and bills print from the browser on A4 or 80mm receipt printers.",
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
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export function LandingPage() {
  return (
    <div className={cn(sans.className, "min-h-screen bg-background text-foreground antialiased selection:bg-primary/20")}>
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-8">
          <Link href="/" className="flex items-center gap-2" aria-label="RxSync home">
            <Image src="/icon.svg" alt="" width={32} height={32} className="size-8" />
            <span className={cn(serif.className, "text-[22px] font-semibold tracking-tight text-foreground")}>RxSync</span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Page sections">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="hidden sm:block">
              <LanguageSwitcher compact />
            </div>
            <Link href="/login" className="px-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Log in
            </Link>
            <Link
              href="/signup"
              className="hidden items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] transition-all hover:brightness-105 active:translate-y-px sm:inline-flex"
            >
              Start free trial
            </Link>
          </div>
        </div>
      </header>

      <main className="pt-16 pb-24 sm:pt-20 lg:pb-0">
        {/* 1. Hero */}
        <section className="relative overflow-hidden py-12 sm:py-16 lg:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:24px_24px]"
          />
          <div className="relative mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-6">
            <div className="flex flex-col items-start gap-5 lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full bg-success/10 px-3.5 py-1.5 text-[13px] font-semibold text-success shadow-sm">
                <BadgeCheck className="size-4" aria-hidden />
                14-day free trial · No card needed
              </span>
              <h1 className={cn(serif.className, "max-w-xl text-[38px] font-medium leading-[1.08] tracking-tight text-foreground sm:text-[56px]")}>
                Run your medical store from one screen.
              </h1>
              <p className="max-w-lg text-[17px] leading-relaxed text-muted-foreground sm:text-lg">
                Billing, stock, expiry, Udhaar and GST invoices for Indian pharmacies — fast at the counter, clear for the owner, in English, Hindi and Marathi.
              </p>
              <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row sm:items-center">
                <Link href="/signup" className={primaryCta}>
                  Start your 14-day free trial →
                </Link>
                <a
                  href="#billing-demo"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-4 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
                >
                  <PlayCircle className="size-[18px]" aria-hidden />
                  See how billing works
                </a>
              </div>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm text-muted-foreground">
                {["Works on computer & phone", "Setup in minutes", "Your data stays private"].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl bg-card shadow-xl">
                <Image
                  src="/landing/hero.jpg"
                  alt="Pharmacist scanning a medicine box at the counter, with a billing screen open on a laptop"
                  width={512}
                  height={382}
                  sizes="(min-width: 1024px) 480px, 100vw"
                  className="h-[300px] w-full object-cover sm:h-[460px]"
                  fetchPriority="high"
                  loading="eager"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-foreground/25 via-transparent to-transparent" />
              </div>
              <div className="absolute -top-4 -left-2 flex max-w-[270px] items-center gap-3 rounded-xl bg-card/95 p-3.5 shadow-xl backdrop-blur-md sm:-left-6">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success/10">
                  <Receipt className="size-[18px] text-success" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-foreground">Bill #INV-0142 · ₹1,240</p>
                  <p className="flex items-center gap-1 text-xs font-semibold text-success">
                    <Check className="size-3.5" aria-hidden /> Paid via UPI
                  </p>
                </div>
              </div>
              <div className="absolute -right-2 -bottom-5 flex items-center gap-3 rounded-xl bg-card p-3.5 shadow-xl sm:-right-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning/10">
                  <AlertTriangle className="size-[18px] text-warning" aria-hidden />
                </span>
                <div>
                  <p className="text-[13px] font-bold text-foreground">3 medicines expiring</p>
                  <p className="text-xs font-semibold text-warning">Return to distributor this month</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Stats strip */}
        <section className="bg-muted/60 py-10">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 sm:px-8">
            <p className="text-center text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Built for Indian medical stores
            </p>
            <div className="grid grid-cols-2 gap-6 text-center md:grid-cols-4">
              {[
                ["1", "App for billing, stock & Udhaar"],
                ["3", "Languages: English, हिंदी, मराठी"],
                ["0", "Notebooks needed for Udhaar"],
                ["GST", "Invoicing & credit notes built in"],
              ].map(([n, label]) => (
                <div key={label} className="flex flex-col items-center">
                  <span className={cn(serif.className, "text-[40px] font-semibold leading-none text-foreground sm:text-[56px]")}>{n}</span>
                  <span className="mt-2 text-sm text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Problem → solution */}
        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="A modern apothecary" title="Why chemists are leaving the notebook behind" />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {PROBLEMS.map((p) => (
                <div key={p.before} className="flex flex-col justify-between rounded-2xl bg-card p-7 shadow-sm sm:p-8">
                  <div>
                    <span
                      className={cn(
                        "mb-6 flex size-12 items-center justify-center rounded-xl",
                        p.tone === "warning" ? "bg-warning/10 text-warning" : "bg-muted text-foreground",
                      )}
                    >
                      <p.icon className="size-6" aria-hidden />
                    </span>
                    <p className="mb-4 text-muted-foreground line-through decoration-muted-foreground/50">{p.before}</p>
                  </div>
                  <p className="flex items-start gap-2.5 pt-2 font-semibold text-primary">
                    <ArrowDown className="mt-0.5 size-5 shrink-0" aria-hidden />
                    {p.after}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Product showcase */}
        <section id="billing-demo" className="scroll-mt-24 bg-muted/60 py-16 sm:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-6">
            <div className="overflow-hidden rounded-2xl bg-card p-4 shadow-xl sm:p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between rounded-lg bg-muted/70 p-3">
                <div className="flex items-center gap-2">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-3 rounded-full bg-accent" />
                  ))}
                  <span className="ml-2 text-[11px] font-semibold text-muted-foreground">Billing · Quick sale</span>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  {["F2 Search", "Alt+H Hold", "F8 Checkout"].map((k) => (
                    <span key={k} className="rounded bg-card px-2 py-0.5 text-[11px] font-bold text-foreground">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mb-4 flex items-center gap-3 rounded-lg bg-muted/50 p-3">
                <Search className="size-5 text-foreground" aria-hidden />
                <span className="flex-1 text-sm font-medium text-foreground">Dolo 650</span>
                <span className="rounded bg-card px-2 py-1 text-[11px] text-muted-foreground">Scan or type</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground">
                      <th className="px-3 py-2.5 font-semibold">Medicine</th>
                      <th className="px-2 py-2.5 font-semibold">Batch</th>
                      <th className="px-2 py-2.5 font-semibold">Exp</th>
                      <th className="px-2 py-2.5 font-semibold">MRP</th>
                      <th className="px-2 py-2.5 font-semibold">Qty</th>
                      <th className="px-2 py-2.5 font-semibold">Disc</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="text-foreground">
                    {[
                      ["Dolo 650mg Strip", "B204", "11/27", "₹34.50", "2", "10%", "₹62.10"],
                      ["Augmentin 625 Duo", "K891", "08/27", "₹201.00", "1", "5%", "₹190.95"],
                      ["Betadine 10% Ointment", "M412", "04/28", "₹115.00", "1", "0%", "₹115.00"],
                    ].map((row, i) => (
                      <tr key={row[0]} className={i % 2 ? "bg-muted/30" : undefined}>
                        <td className="px-3 py-3 font-semibold">{row[0]}</td>
                        <td className="px-2 py-3 font-mono text-xs">{row[1]}</td>
                        <td className="px-2 py-3 font-semibold text-success">{row[2]}</td>
                        <td className="px-2 py-3">{row[3]}</td>
                        <td className="px-2 py-3 font-bold">{row[4]}</td>
                        <td className="px-2 py-3 text-warning">{row[5]}</td>
                        <td className="px-3 py-3 text-right font-bold">{row[6]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/50 p-4">
                <div>
                  <span className="block text-sm text-muted-foreground">Grand total (incl. GST)</span>
                  <span className={cn(serif.className, "text-[22px] font-bold text-foreground")}>₹368.05</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                  <span className="rounded-lg bg-card px-3.5 py-2 text-foreground">Cash</span>
                  <span className="rounded-lg bg-primary px-3.5 py-2 text-primary-foreground shadow-sm">UPI QR</span>
                  <span className="rounded-lg bg-card px-3.5 py-2 text-foreground">Card</span>
                  <span className="rounded-lg bg-warning/10 px-3.5 py-2 text-warning">Udhaar</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-4 lg:col-span-5">
              <Eyebrow>Speed at the counter</Eyebrow>
              <h2 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
                Scan or search, pick the batch, done.
              </h2>
              <p className="leading-relaxed text-muted-foreground">
                RxSync picks the earliest-expiring batch first (FEFO), applies discounts and free items, and works out the GST for you.
              </p>
              <ul className="flex flex-col gap-3 py-2">
                <Tick>Barcode scanning with a USB scanner or the phone camera</Tick>
                <Tick>Keyboard shortcuts so your hands never leave the keys</Tick>
                <Tick>Hold a bill and serve the next customer in the rush</Tick>
                <Tick>Take cash, UPI, card or mark it as Udhaar</Tick>
              </ul>
              <Link href="/signup" className={cn(primaryCta, "px-6 py-3.5")}>
                Try fast billing free →
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Features grid */}
        <section id="features" className="scroll-mt-24 py-16 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Everything in one app" title="Everything your chemist shop needs, in one place" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="flex flex-col rounded-xl bg-card p-6 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md">
                  <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-muted text-primary">
                    <f.icon className="size-[22px]" aria-hidden />
                  </span>
                  <h3 className={cn(serif.className, "mb-2 text-lg font-semibold text-foreground")}>{f.title}</h3>
                  <p className="text-sm text-muted-foreground">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Feature spotlights */}
        <section className="bg-muted/60 py-16">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-16 px-4 sm:px-8 lg:gap-24">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="flex flex-col items-start gap-3">
                <Eyebrow>WhatsApp & payments</Eyebrow>
                <h3 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
                  Share the bill on WhatsApp in one tap
                </h3>
                <p className="leading-relaxed text-muted-foreground">
                  No lost thermal slips. Send a clean PDF bill with your shop name, drug licence number and UPI QR (set up once in Settings), so customers can pay from home or at the counter.
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <QrCode className="size-[18px]" aria-hidden /> The QR asks for the exact amount due
                </p>
              </div>
              <Photo src="/landing/whatsapp-share.jpg" alt="Store owner showing a digital bill on his phone to a smiling customer" className="h-[300px] sm:h-[380px]" />
            </div>

            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="order-2 lg:order-1">
                <Photo src="/landing/expiry-shelf.jpg" alt="Pharmacist checking medicine stock on a tablet in front of organised shelves" className="h-[300px] sm:h-[380px]" />
              </div>
              <div className="order-1 flex flex-col items-start gap-3 lg:order-2">
                <Eyebrow>Stock control</Eyebrow>
                <h3 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
                  Never sell an expired strip again
                </h3>
                <p className="leading-relaxed text-muted-foreground">
                  RxSync suggests the batch closest to expiry first (FEFO) and lists what is expiring soon, so you can return unsold strips to your stockist in time.
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <TimerReset className="size-[18px]" aria-hidden /> Spot expiring stock early
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="flex flex-col items-start gap-3">
                <Eyebrow>Profit at a glance</Eyebrow>
                <h3 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
                  Know your profit every evening, over chai
                </h3>
                <p className="leading-relaxed text-muted-foreground">
                  Close the counter with clarity: cash, UPI and card collection, gross profit and supplier dues, without a calculator.
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <Mail className="size-[18px]" aria-hidden /> Turn on a daily summary email with sales and top sellers
                </p>
              </div>
              <Photo src="/landing/profit-chai.jpg" alt="Pharmacy owner smiling at a sales chart on her laptop, with a cup of chai" className="h-[300px] sm:h-[380px]" />
            </div>
          </div>
        </section>

        {/* 7. Safe for real money */}
        <section className="py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <div className="rounded-3xl bg-[#2f4937] p-7 text-white shadow-xl sm:p-14">
              <div className="mb-10 max-w-2xl sm:mb-12">
                <Eyebrow className="mb-2 text-[#beebc6]">Safe for real money</Eyebrow>
                <h2 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight sm:text-[40px]")}>
                  Mistakes happen. Your records stay right.
                </h2>
                <p className="mt-3 text-white/80">Corrections never leave your numbers out of step.</p>
              </div>
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                {SAFETY.map((s) => (
                  <div key={s.title} className="flex items-start gap-4">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
                      <s.icon className="size-6 text-[#beebc6]" aria-hidden />
                    </span>
                    <div>
                      <h3 className={cn(serif.className, "mb-1 text-xl font-medium")}>{s.title}</h3>
                      <p className="text-sm leading-relaxed text-white/80">{s.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 8. Team roles */}
        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Team roles" title="One app for the whole team, with the right access for each role" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
              {ROLES.map((r) => (
                <div key={r.title} className="rounded-xl bg-card p-6 shadow-sm">
                  <div className="mb-4 flex items-center justify-between">
                    <r.icon className="size-6 text-foreground" aria-hidden />
                    <span className="rounded bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground">{r.badge}</span>
                  </div>
                  <h3 className={cn(serif.className, "mb-2 text-lg font-semibold text-foreground")}>{r.title}</h3>
                  <p className="text-sm text-muted-foreground">{r.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 9. Assistant */}
        <section className="bg-muted/60 py-16 sm:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-2 lg:gap-6">
            <div className="flex flex-col items-start gap-3">
              <Eyebrow>Built-in assistant</Eyebrow>
              <h2 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight text-foreground sm:text-[40px]")}>
                Ask RxSync, in your language.
              </h2>
              <p className="leading-relaxed text-muted-foreground">
                Ask about stock, customer dues or today&apos;s sales by typing or speaking — in English, Hindi (हिंदी) or Marathi (मराठी).
              </p>
              <ul className="flex flex-col gap-3 py-2">
                <Tick>Speak your question in English, Hindi or Marathi</Tick>
                <Tick>Share a customer&apos;s balance on WhatsApp in one tap</Tick>
                <Tick>Plain answers, no accounting jargon</Tick>
              </ul>
            </div>
            <div className="flex justify-center">
              <div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-xl">
                <div className="mb-4 flex items-center justify-between rounded-xl bg-muted/60 p-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <MessageCircle className="size-4" aria-hidden />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-foreground">RxSync Assistant</p>
                      <p className="text-[11px] font-semibold text-success">● EN / हिं / मरा</p>
                    </div>
                  </div>
                  <Mic className="size-5 text-foreground" aria-hidden />
                </div>
                <div className="flex flex-col gap-3.5 text-[13px]">
                  <div className="flex max-w-[85%] items-center gap-2 self-end rounded-2xl rounded-tr-sm bg-accent p-3 text-foreground">
                    <span>रमेश का उधार कितना बाकी है?</span>
                    <Mic className="size-3.5 text-primary" aria-hidden />
                  </div>
                  <div className="max-w-[90%] self-start rounded-2xl rounded-tl-sm bg-muted p-3.5 text-foreground shadow-sm">
                    <p className="mb-1 font-semibold">रमेश पाटील</p>
                    <p className="text-sm font-bold text-warning">₹4,260 बाकी हैं</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">पिछला भुगतान: 2 Oct (₹1,000 UPI)</p>
                    <span className="mt-2.5 inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm">
                      <Send className="size-3" aria-hidden /> Share balance on WhatsApp
                    </span>
                  </div>
                  <div className="flex max-w-[85%] items-center gap-2 self-end rounded-2xl rounded-tr-sm bg-accent p-3 text-foreground">
                    <span>आजचा गल्ला किती झाला?</span>
                    <Mic className="size-3.5 text-primary" aria-hidden />
                  </div>
                  <div className="max-w-[90%] self-start rounded-2xl rounded-tl-sm bg-muted p-3.5 text-foreground shadow-sm">
                    <p className="mb-1 font-semibold">
                      आजची एकूण विक्री: <span className="font-bold text-success">₹38,450</span>
                    </p>
                    <p className="text-xs text-muted-foreground">Cash ₹14,200 · UPI ₹24,250</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10. How it works */}
        <section id="how-it-works" className="scroll-mt-24 py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Easy start" title="Live on your counter in 3 easy steps" />
            <ol className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex flex-col items-center rounded-2xl bg-card p-8 text-center shadow-sm">
                  <span className={cn(serif.className, "mb-5 flex size-14 items-center justify-center rounded-full bg-muted text-[22px] font-bold text-foreground")}>
                    {i + 1}
                  </span>
                  <h3 className={cn(serif.className, "mb-2 text-xl font-semibold text-foreground")}>{s.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-12 text-center">
              <Link href="/signup" className={cn(primaryCta, "px-8")}>
                Create my store →
              </Link>
            </div>
          </div>
        </section>

        {/* 11. Testimonials — only real quotes (TESTIMONIALS above) */}
        {TESTIMONIALS.length > 0 ? (
          <section className="bg-muted/60 py-16 sm:py-20">
            <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
              <SectionTitle eyebrow="From our stores" title="What chemists say" />
              <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
                {TESTIMONIALS.map((t) => (
                  <figure key={t.name} className="flex w-[85%] shrink-0 snap-center flex-col justify-between rounded-2xl bg-card p-8 shadow-sm md:w-auto">
                    <blockquote className="mb-6 italic leading-relaxed text-foreground">&ldquo;{t.quote}&rdquo;</blockquote>
                    <figcaption>
                      <p className="text-[13px] font-bold text-foreground">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.store}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* 12. Before vs after */}
        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Before & after" title="The upgrade at your counter" />
            <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
              <div className="rounded-2xl bg-muted/60 p-7 sm:p-8">
                <h3 className={cn(serif.className, "mb-6 flex items-center gap-2 text-xl text-foreground")}>
                  <span className="size-3 rounded-full bg-destructive" /> Notebook & calculator
                </h3>
                <ul className="flex flex-col gap-4 text-sm text-muted-foreground">
                  {COMPARE.map(([before]) => (
                    <li key={before} className="flex items-start gap-3">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden /> {before}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl bg-card p-7 shadow-md sm:p-8">
                <h3 className={cn(serif.className, "mb-6 flex items-center gap-2 text-xl text-primary")}>
                  <span className="size-3 rounded-full bg-primary" /> With RxSync
                </h3>
                <ul className="flex flex-col gap-4 text-sm font-medium text-foreground">
                  {COMPARE.map(([, after]) => (
                    <li key={after} className="flex items-start gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {after}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 13. Pricing */}
        <section id="pricing" className="scroll-mt-24 bg-muted/60 py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Simple plans" title="Start free. Plans that fit your shop." sub="Try every feature free for 14 days. No card needed." />
            <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-8 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl bg-card p-8 shadow-sm sm:p-10">
                <div>
                  <h3 className={cn(serif.className, "mb-1 text-[22px] font-semibold text-foreground")}>14-day free trial</h3>
                  <p className="mb-6 text-sm text-muted-foreground">Try everything at your counter before you pay.</p>
                  <p className="mb-6">
                    <span className={cn(serif.className, "text-[48px] font-bold text-foreground sm:text-[56px]")}>₹0</span>
                    <span className="text-sm text-muted-foreground"> / 14 days</span>
                  </p>
                  <ul className="mb-8 flex flex-col gap-3 text-sm text-muted-foreground">
                    {["Every feature included", "Unlimited billing", "English, हिंदी, मराठी", "Barcode scanning", "WhatsApp PDF bills & UPI QR"].map((t) => (
                      <li key={t} className="flex items-center gap-2">
                        <Check className="size-4 text-primary" aria-hidden /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/signup" className="w-full rounded-xl bg-muted py-3.5 text-center text-sm font-semibold text-foreground transition-colors hover:bg-accent">
                  Start 14-day free trial
                </Link>
              </div>
              <div className="relative flex flex-col justify-between rounded-2xl bg-card p-8 shadow-xl ring-1 ring-primary/20 sm:p-10">
                {PRO_PRICE_MONTHLY ? (
                  <div>
                    <h3 className={cn(serif.className, "mb-1 text-[22px] font-semibold text-foreground")}>RxSync Pro</h3>
                    <p className="mb-6 text-sm text-muted-foreground">For the busy pharmacy that runs on RxSync every day.</p>
                    <p className="mb-6">
                      <span className={cn(serif.className, "text-[48px] font-bold text-foreground sm:text-[56px]")}>{PRO_PRICE_MONTHLY}</span>
                      <span className="text-sm text-muted-foreground"> / month</span>
                      {PRO_PRICE_YEARLY ? (
                        <span className="mt-1 block text-xs font-semibold text-primary">or {PRO_PRICE_YEARLY} / year</span>
                      ) : null}
                    </p>
                    <ul className="mb-8 flex flex-col gap-3 text-sm text-foreground">
                      {["Everything in the trial", "Staff logins with roles", "GST, profit & collection reports", "Daily summary email", "Email support"].map((t) => (
                        <li key={t} className="flex items-center gap-2">
                          <Check className="size-4 text-primary" aria-hidden /> {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  // No price decided yet: say so plainly, and only promise what the
                  // app already does (no card at signup, trial-ending reminder
                  // emails, records kept when the trial ends).
                  <div>
                    <h3 className={cn(serif.className, "mb-1 text-[22px] font-semibold text-foreground")}>Plans after your trial</h3>
                    <p className="mb-6 text-sm text-muted-foreground">Our paid plans are being finalised.</p>
                    <p className="mb-6 mt-9">
                      <span className={cn(serif.className, "text-[40px] font-bold leading-none text-foreground sm:text-[48px]")}>Coming soon</span>
                    </p>
                    <ul className="mb-8 flex flex-col gap-3 text-sm text-foreground">
                      {[
                        "Nothing to pay during your trial",
                        "We email you before your trial ends",
                        "Your bills, stock and Udhaar records stay saved",
                      ].map((t) => (
                        <li key={t} className="flex items-center gap-2">
                          <Check className="size-4 text-primary" aria-hidden /> {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(PRO_PRICE_MONTHLY ? "RxSync Pro" : "RxSync pricing")}`}
                  className={cn(primaryCta, "w-full py-3.5")}
                >
                  {PRO_PRICE_MONTHLY ? "Get RxSync Pro" : "Ask about pricing"}
                </a>
              </div>
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              Questions about plans? Email{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>
            </p>
          </div>
        </section>

        {/* 14. FAQ */}
        <section id="faq" className="scroll-mt-24 py-16 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow="Common questions" title="Frequently asked questions" />
            <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-6">
              {FAQ.map((item) => (
                <details key={item.q} name="landing-faq" className="group rounded-xl bg-card p-5 shadow-sm sm:p-6">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
                    <h3 className={cn(serif.className, "text-lg font-semibold text-foreground")}>{item.q}</h3>
                    <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              More answers on the <Link href="/faq" className="font-semibold text-primary underline">FAQ page</Link>.
            </p>
          </div>
        </section>

        {/* 15. Final CTA */}
        <section className="py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#3a5a42] to-[#2f4937] p-7 text-white shadow-2xl sm:p-12">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-6">
                <div className="flex flex-col items-start gap-3 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-[#beebc6]">
                    <span className="size-2 rounded-full bg-[#beebc6]" /> 14-day free trial · No card needed
                  </span>
                  <h2 className={cn(serif.className, "text-[28px] font-medium leading-tight tracking-tight sm:text-[40px]")}>
                    Give your counter 14 days. You won&apos;t go back to the notebook.
                  </h2>
                  <p className="max-w-lg text-white/80">
                    Set up your store in minutes and run billing, stock and Udhaar from one screen.
                  </p>
                  <div className="flex w-full flex-col gap-3 pt-3 sm:w-auto sm:flex-row sm:items-center">
                    <Link
                      href="/signup"
                      className="inline-flex items-center justify-center rounded-xl bg-card px-7 py-4 text-sm font-semibold text-foreground shadow-lg transition-colors hover:bg-muted"
                    >
                      Start your free trial →
                    </Link>
                    <a href={contactHref} className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-4 text-sm font-semibold text-white transition-colors hover:bg-white/10">
                      {WHATSAPP_NUMBER ? <MessageCircle className="size-[18px]" aria-hidden /> : <Mail className="size-[18px]" aria-hidden />}
                      {WHATSAPP_NUMBER ? "Talk on WhatsApp" : "Email us"}
                    </a>
                  </div>
                </div>
                <div className="lg:col-span-5">
                  <Photo
                    src="/landing/pharmacist-couple.jpg"
                    height={286}
                    alt="Pharmacist couple standing proudly behind their organised pharmacy counter"
                    className="h-[240px] sm:h-[320px]"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background pb-24 lg:pb-0">
        <div className="mx-auto max-w-7xl px-4 pt-10 pb-6 sm:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-12 lg:gap-6">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Image src="/icon.svg" alt="" width={32} height={32} className="size-8" />
                <span className={cn(serif.className, "text-[22px] font-semibold text-foreground")}>RxSync</span>
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                Run your medical store from one screen. Billing, stock, expiry, Udhaar and GST for Indian pharmacies.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-2">
              <h4 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-foreground">Product</h4>
              {NAV.map((item) => (
                <a key={item.href} href={item.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                  {item.label}
                </a>
              ))}
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-2">
              <h4 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-foreground">Help & legal</h4>
              <Link href="/terms" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Terms of Service</Link>
              <Link href="/privacy" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Privacy Policy</Link>
              <Link href="/faq" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Help & FAQ</Link>
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-3">
              <h4 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-foreground">Contact</h4>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-sm text-foreground hover:underline">{SUPPORT_EMAIL}</a>
              {WHATSAPP_NUMBER ? (
                <a href={`https://wa.me/${WHATSAPP_NUMBER}`} className="text-sm text-foreground hover:underline">WhatsApp us</a>
              ) : null}
              <Link href="/login" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Log in</Link>
            </div>
          </div>
          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-5 text-center sm:flex-row sm:text-left">
            <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} RxSync. Made with care for Indian medical stores.</p>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <span className="h-1.5 w-2.5 rounded-sm bg-[#ff9933]" />
              <span className="h-1.5 w-2.5 rounded-sm border border-border bg-white" />
              <span className="h-1.5 w-2.5 rounded-sm bg-[#138808]" />
              <span className="ml-1">Made for Bharat&apos;s pharmacists</span>
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile: sticky trial button (from the Stitch mobile design) */}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-2.5">
          <a
            href={contactHref}
            aria-label={WHATSAPP_NUMBER ? "Chat on WhatsApp" : "Email RxSync"}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"
          >
            {WHATSAPP_NUMBER ? <MessageCircle className="size-6" aria-hidden /> : <Mail className="size-6" aria-hidden />}
          </a>
          <Link
            href="/signup"
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] active:translate-y-px"
          >
            <BadgeCheck className="size-5" aria-hidden />
            Start 14-day free trial
          </Link>
        </div>
      </div>
    </div>
  );
}
