import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ScanBarcode,
  PackageSearch,
  Wallet,
  FileSpreadsheet,
  LineChart,
  Languages,
  ArrowRight,
  ArrowDown,
  X,
  Check,
  Sunrise,
  Users,
  Truck,
  MessageCircle,
  Moon,
  ClipboardCheck,
  Pill,
  Stethoscope,
  ShieldCheck,
  MessagesSquare,
  Crown,
  Syringe,
  Calculator,
  UserRound,
  HelpCircle,
  Receipt,
} from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import { LandingJourney } from "./landing-journey";

const NAV_LINKS = [
  { href: "#journey", label: "How it works" },
  { href: "#time-saved", label: "Time saved" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

const FEATURES = [
  {
    icon: ScanBarcode,
    title: "Billing & POS",
    body: "Scan a barcode, FEFO picks the right batch, CGST/SGST work themselves out. Keyboard shortcuts keep the counter moving.",
    // The one feature card with a hover detail — a scan-line sweep, tied
    // directly to this card's own subject (barcode scanning at the
    // counter). The others stay quiet on purpose.
    scanEffect: true,
  },
  {
    icon: PackageSearch,
    title: "Inventory",
    body: "Every batch tracked to its expiry date. Low-stock alerts before you run out, not after. Bulk import your whole stock list from Excel.",
  },
  {
    icon: Wallet,
    title: "Udhaar & payables",
    body: "Customer credit and supplier payables as running ledgers, not a notebook. Payment reminders sent straight to WhatsApp.",
  },
  {
    icon: FileSpreadsheet,
    title: "GST & filing",
    body: "GST-compliant invoices from the first sale. GSTR-1 and GSTR-3B export ready when your CA calls, not assembled by hand.",
  },
  {
    icon: LineChart,
    title: "Reports that matter",
    body: "Gross profit, daily collection, stock statement, sales trends — real numbers pulled from what you actually sold, not estimates.",
  },
  {
    icon: Languages,
    title: "Hindi & Marathi",
    body: "The whole app works in your language, not just the invoices. Switch anytime from Settings.",
  },
];

const BEFORE_AFTER = [
  {
    before: "Flip through a paper register to find a customer's udhaar balance",
    after: "Their balance shows the moment you search their name",
  },
  {
    before: "Add up GST by hand, or in a separate Excel sheet, every single bill",
    after: "CGST and SGST calculated the instant you scan the item",
  },
  {
    before: "Walk the shelves to notice what's about to run out",
    after: "The dashboard flags it before it becomes a lost sale",
  },
  {
    before: "Retype the same invoice format, batch number, and expiry by hand",
    after: "FEFO picks the right batch and fills the invoice for you",
  },
  {
    before: "Scramble to assemble a month's sales for your CA at filing time",
    after: "GSTR-1 and GSTR-3B export ready whenever they ask",
  },
];

const DAY_TIMELINE = [
  {
    time: "9:02 AM",
    icon: Sunrise,
    title: "Open up",
    detail: "Dashboard's already flagged what's low on stock and what's expiring this month — before the first customer walks in.",
  },
  {
    time: "11:40 AM",
    icon: Users,
    title: "Midday rush",
    detail: "Scan, scan, scan. FEFO quietly picks the oldest batch every time, GST works itself out, and a regular's bill goes straight to their udhaar.",
  },
  {
    time: "2:15 PM",
    icon: Truck,
    title: "Stock comes in",
    detail: "Record the stockist's invoice once — batch numbers, expiry, GST and all — and it's on the shelf and in the system together.",
  },
  {
    time: "6:30 PM",
    icon: MessageCircle,
    title: "Chase a balance",
    detail: "One customer's udhaar has been sitting a while. A WhatsApp reminder with their exact balance goes out in two taps.",
  },
  {
    time: "9:00 PM",
    icon: Moon,
    title: "Close the counter",
    detail: "Daily Collection shows cash, UPI, and card against what was actually billed today — no manual tallying against a notebook.",
  },
];

const INDIA_FEATURES = [
  {
    icon: ClipboardCheck,
    title: "Schedule H / H1 register",
    body: "Every prescription-only sale logged the way an inspection expects to see it — not a separate diary kept by hand.",
  },
  {
    icon: Pill,
    title: "Salt substitute finder",
    body: "Out of stock? Search by the actual salt, not the brand name, and see what's on your own shelf right now.",
  },
  {
    icon: Stethoscope,
    title: "Doctor & prescription capture",
    body: "Prescribing doctor's name and registration number on the bill when it's a Schedule H sale — not an afterthought field.",
  },
  {
    icon: Receipt,
    title: "Payment receipt vouchers",
    body: "A proper जमा पावती for every udhaar payment — old balance, amount received, closing balance — the format your customers already expect, not a generic printout.",
  },
];

const ROLES = [
  {
    icon: Crown,
    role: "Owner",
    detail: "Everything — store setup, every module, every report, without asking anyone's permission.",
  },
  {
    icon: Syringe,
    role: "Pharmacist",
    detail: "The same day-to-day floor as the owner — billing, inventory, purchases — minus store-level configuration.",
  },
  {
    icon: Calculator,
    role: "Accountant",
    detail: "Full financial visibility — reports, expenses, ledgers, GST exports — without editing the medicine catalog itself.",
  },
  {
    icon: UserRound,
    role: "Staff",
    detail: "The counter role — billing and day-to-day sales, shaped around what that job actually needs.",
  },
];

const FAQ_TEASER = [
  {
    q: "What happens when my trial ends?",
    a: "Access pauses until you subscribe — nothing is charged automatically, since we never collect payment details during the trial.",
  },
  {
    q: "Can I bring in my existing medicine list from Excel?",
    a: "Yes — the Inventory page reads your Excel or CSV file, matches your columns automatically, and lets you fix anything it couldn't guess before importing.",
  },
  {
    q: "Can I give a free item on a sale, or get free stock from a supplier?",
    a: "Yes to both — and RxSync keeps the accounting correct either way, so a free item never quietly distorts your real margin.",
  },
  {
    q: "Is my data safe from other stores using RxSync?",
    a: "Yes — every store's data is isolated at the database level. No store can see another's inventory, sales, or customers.",
  },
];

const TRIAL_STEPS = [
  {
    title: "Day 1 to 14: everything's free",
    detail: "Full access, real data, no watermark or crippled features. Nothing to configure to \"unlock\" the trial.",
  },
  {
    title: "Day 14: it doesn't cut you off mid-sale",
    detail: "You'll see a reminder in the app. There's no automatic charge — we don't have your card, because we never asked for one.",
  },
  {
    title: "When you're ready: a real conversation",
    detail: "Message us on WhatsApp, we confirm payment, and activate Pro on your account — usually the same day.",
  },
];

export default async function Home() {
  const profile = await getCurrentProfile();

  if (profile) {
    redirect(profile.role === "platform_admin" ? "/admin" : "/dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col bg-background selection:bg-primary/20">
      {/* Header */}
      <header className="sticky top-0 z-50 flex items-center justify-between border-b border-border/50 bg-background/85 px-4 py-4 backdrop-blur-md sm:px-8">
        <p className="font-heading text-2xl font-black tracking-tight text-[#14532d]">
          Rx<span className="text-[#84cc16]">Sync</span>
        </p>
        <nav className="hidden items-center gap-6 text-xs font-semibold text-muted-foreground md:flex">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition-colors hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          <Button variant="outline" size="sm" render={<Link href="/login" />}>
            Sign in
          </Button>
          <Button size="sm" render={<Link href="/signup" />} className="hidden sm:inline-flex">
            Start Free
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto flex w-full max-w-6xl flex-col-reverse items-center gap-10 px-4 pt-8 pb-20 sm:px-8 lg:flex-row lg:gap-16 lg:pt-16">
        <div className="flex max-w-xl flex-col items-center gap-6 text-center lg:items-start lg:text-left">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            For independent pharmacies
          </p>
          <h1 className="font-heading text-4xl font-black leading-[1.08] tracking-tight text-foreground sm:text-5xl">
            Your counter, your stock, your GST filing — finally in one place.
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
            Bill with a barcode scan, track every batch to its expiry date, keep
            udhaar without a notebook, and export GSTR-1/3B when it&apos;s time to
            file. Built for how Indian pharmacies actually run.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Button size="lg" render={<Link href="/signup" />} className="gap-2">
              Start free trial
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="lg" render={<Link href="/login" />}>
              Sign in
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Free for 14 days. No card required.
          </p>
        </div>

        {/* Mini invoice card — feeds out like a receipt printer on load, then
            settles into its resting tilt; its own lines print in top to
            bottom, reusing the same motion the "How it works" strip uses
            below so the whole page reads as one printing motif. A real
            worked example, not a screenshot of someone else's product. */}
        <div className="receipt-card-feed w-full max-w-[300px] shrink-0 rounded-2xl border border-border bg-card p-5 shadow-[0_16px_40px_-16px_rgba(51,41,28,0.3)] sm:max-w-[320px]">
          <div
            className="receipt-line flex items-center justify-between border-b border-dashed border-border pb-3"
            style={{ animationDelay: "250ms" }}
          >
            <span className="font-heading text-sm font-bold text-foreground">TAX INVOICE</span>
            <span className="font-mono text-[10px] text-muted-foreground">#INV-0842</span>
          </div>
          <div className="flex flex-col gap-2.5 py-4">
            <div className="receipt-line flex flex-col gap-1" style={{ animationDelay: "450ms" }}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-foreground">Paracetamol 650mg <span className="text-muted-foreground">×2</span></span>
                <span className="font-mono text-xs text-foreground">₹48.00</span>
              </div>
              <p className="font-mono text-[10px] text-muted-foreground">Batch PCT2601 · Exp 12/27</p>
            </div>
            <div className="receipt-line flex flex-col gap-1" style={{ animationDelay: "650ms" }}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-foreground">Amoxicillin 500mg <span className="text-muted-foreground">×1</span></span>
                <span className="font-mono text-xs text-foreground">₹42.00</span>
              </div>
              <p className="font-mono text-[10px] text-muted-foreground">Batch AMX2504 · Exp 06/26</p>
            </div>
          </div>
          <div
            className="receipt-line flex flex-col gap-1 border-t border-dashed border-border pt-3"
            style={{ animationDelay: "850ms" }}
          >
            <div className="flex items-baseline justify-between text-[11px] text-muted-foreground">
              <span>CGST + SGST</span>
              <span className="font-mono">₹4.50</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-heading text-sm font-bold text-foreground">Total</span>
              <span className="font-mono text-base font-bold text-primary">₹94.50</span>
            </div>
          </div>
        </div>
      </section>

      {/* Journey */}
      <section id="journey" className="bg-secondary/50 px-4 py-20 sm:px-8">
        <p className="mb-10 text-center text-xs font-bold uppercase tracking-widest text-primary">
          How it works
        </p>
        <LandingJourney />
      </section>

      {/* A day at the counter — a narrative walkthrough, not another feature
          list. Timestamps styled like a receipt printer's own timestamp
          line, continuing the same motif rather than switching styles. */}
      <section id="day" className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-8">
        <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
          One ordinary Tuesday
        </p>
        <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          A day at the counter
        </h2>
        <div className="relative flex flex-col gap-8 pl-2">
          {/* Base line — always fully visible, no animation dependency at
              all. The progress overlay below is a pure decorative addition
              on top of it: if its scroll-linked fill never animates for any
              reason, this base line is still there exactly as it is now. */}
          <div className="absolute top-2 bottom-2 left-[27px] w-px bg-border sm:left-[31px]" aria-hidden="true" />
          {/* Progress overlay — fills in with the page's own scroll as you
              read down the timeline, the one deliberately scroll-linked
              moment on this page. Its resting state (scaleY(0), nothing
              drawn yet) is indistinguishable from "no overlay exists",
              which is exactly the safe base line above — so an unsupported
              browser or a stalled timeline never reads as broken, just as
              the plain static line. */}
          <div
            className="day-progress-line absolute top-2 bottom-2 left-[27px] w-px origin-top bg-primary sm:left-[31px]"
            aria-hidden="true"
          />
          {DAY_TIMELINE.map(({ time, icon: Icon, title, detail }, i) => (
            <div
              key={time}
              className="receipt-line relative flex items-start gap-4 sm:gap-5"
              style={{ animationDelay: `${i * 120}ms` }}
            >
              <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary shadow-sm sm:h-14 sm:w-14">
                <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <div className="flex flex-1 flex-col gap-0.5 pt-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  {time}
                </span>
                <h3 className="font-heading text-base font-bold text-foreground">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Time saved / ease — a concrete before/after, not a made-up stat */}
      <section id="time-saved" className="mx-auto w-full max-w-4xl px-4 py-20 sm:px-8">
        <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
          Time back in your day
        </p>
        <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Not a new way to work. Less work.
        </h2>
        <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {BEFORE_AFTER.map((row) => (
            <div key={row.before} className="grid grid-cols-1 sm:grid-cols-2">
              <div className="flex items-start gap-3 p-5 sm:border-r sm:border-border">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive/70" />
                <p className="text-sm leading-relaxed text-muted-foreground">{row.before}</p>
              </div>
              <div className="flex items-start gap-3 bg-primary/5 p-5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <p className="text-sm leading-relaxed text-foreground">{row.after}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* See the math — the two things every feature list mentions but
          nobody actually shows: how FEFO picks a batch, and how GST gets
          reverse-calculated from an MRP. Illustrated instead of described,
          for anyone who wants to know it's not just marketing language. */}
      <section className="mx-auto w-full max-w-5xl px-4 py-20 sm:px-8">
        <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
          Not just a claim
        </p>
        <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          See the math, don&apos;t just take our word for it
        </h2>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* FEFO panel */}
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-foreground">
              FEFO batch picking
            </h3>
            <p className="text-xs text-muted-foreground">
              Same medicine, three batches on the shelf. RxSync always bills from the one expiring soonest.
            </p>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="fefo-pulse relative flex flex-1 flex-col items-center gap-1 rounded-xl border-2 border-primary bg-primary/10 p-3">
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                  Auto-picked
                </span>
                <span className="font-mono text-xs font-bold text-foreground">Batch A</span>
                <span className="font-mono text-[11px] text-muted-foreground">Exp 03/26</span>
              </div>
              <div className="flex flex-1 flex-col items-center gap-1 rounded-xl border border-border bg-muted/40 p-3 opacity-60">
                <span className="text-[10px] font-semibold text-transparent select-none">·</span>
                <span className="font-mono text-xs font-bold text-foreground">Batch B</span>
                <span className="font-mono text-[11px] text-muted-foreground">Exp 08/26</span>
              </div>
              <div className="flex flex-1 flex-col items-center gap-1 rounded-xl border border-border bg-muted/40 p-3 opacity-60">
                <span className="text-[10px] font-semibold text-transparent select-none">·</span>
                <span className="font-mono text-xs font-bold text-foreground">Batch C</span>
                <span className="font-mono text-[11px] text-muted-foreground">Exp 12/26</span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              You never have to remember which batch is oldest — or accidentally sell the new stock while the old stock quietly expires on the shelf.
            </p>
          </div>

          {/* Reverse GST panel */}
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-foreground">
              Reverse GST calculation
            </h3>
            <p className="text-xs text-muted-foreground">
              The MRP printed on the strip already includes GST — RxSync works backward from it on every line, every time.
            </p>
            <div className="flex flex-col items-center gap-2">
              <div className="w-full rounded-xl border border-border bg-muted/40 px-4 py-2 text-center">
                <span className="font-mono text-sm font-bold text-foreground">MRP ₹100.00</span>
                <span className="ml-1.5 text-[10px] text-muted-foreground">(GST-inclusive)</span>
              </div>
              <ArrowDown className="gst-arrow h-4 w-4 text-primary" />
              <div className="grid w-full grid-cols-3 gap-1.5">
                <div className="rounded-lg border border-border bg-background px-2 py-2 text-center">
                  <p className="text-[9px] uppercase tracking-wide text-muted-foreground">Taxable</p>
                  <p className="font-mono text-xs font-bold text-foreground">₹95.24</p>
                </div>
                <div className="rounded-lg border border-border bg-background px-2 py-2 text-center">
                  <p className="text-[9px] uppercase tracking-wide text-muted-foreground">CGST</p>
                  <p className="font-mono text-xs font-bold text-foreground">₹2.38</p>
                </div>
                <div className="rounded-lg border border-border bg-background px-2 py-2 text-center">
                  <p className="text-[9px] uppercase tracking-wide text-muted-foreground">SGST</p>
                  <p className="font-mono text-xs font-bold text-foreground">₹2.38</p>
                </div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Same MRP, correct tax split every single time — not an approximation rounded off at month-end.
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-8">
        <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
          Everything at the counter
        </p>
        <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          One login. Every part of the day.
        </h2>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body, scanEffect }) => (
            <div
              key={title}
              className="group flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(51,41,28,0.2)]"
            >
              <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
                {scanEffect ? (
                  <span
                    className="barcode-scan-line pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-primary opacity-0 transition-opacity duration-150 group-hover:opacity-70"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
              <h3 className="font-heading text-base font-bold text-foreground">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Built for the Indian counter — the compliance/regulatory features
          that are genuinely differentiated, not a repeat of the grid above. */}
      <section className="bg-secondary/40 px-4 py-20 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <div className="mb-12 flex flex-col items-center gap-2 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Built for India, not adapted for it
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              The counter-specific stuff most software skips
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {INDIA_FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex items-start gap-4 rounded-2xl border border-border bg-card p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Your whole team — role-based access gets its own section instead of
          a single bullet, since most small pharmacies genuinely run on 2-4
          people sharing the counter, not one owner alone. */}
      <section className="mx-auto w-full max-w-5xl px-4 py-20 sm:px-8">
        <div className="mb-12 flex flex-col items-center gap-2 text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-primary">
            Not one shared login
          </span>
          <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Built for your whole team
          </h2>
          <p className="max-w-lg text-sm text-muted-foreground">
            Every person on the counter gets their own login, shaped around what their role actually needs to do.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map(({ icon: Icon, role, detail }) => (
            <div key={role} className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="font-heading text-sm font-bold text-foreground">{role}</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* After your trial — removes the "what happens then" hesitation with
          a plain, honest answer instead of silence. */}
      <section className="mx-auto w-full max-w-4xl px-4 py-20 sm:px-8">
        <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
          No surprises
        </p>
        <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          What happens after your trial
        </h2>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {TRIAL_STEPS.map(({ title, detail }, i) => (
            <div key={title} className="flex flex-col gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary font-heading text-sm font-bold text-primary-foreground">
                {i + 1}
              </span>
              <h3 className="font-heading text-sm font-bold text-foreground">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <MessagesSquare className="h-4 w-4 text-primary" />
          <span>No payment gateway yet, so this part is still a real conversation — on purpose, not a placeholder.</span>
        </div>
      </section>

      {/* FAQ teaser — real questions pulled from the actual FAQ page, not
          invented ones designed to make the product look good. */}
      <section id="faq" className="bg-secondary/40 px-4 py-20 sm:px-8">
        <div className="mx-auto w-full max-w-3xl">
          <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-primary">
            Before you ask
          </p>
          <h2 className="mb-12 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Questions people actually ask
          </h2>
          <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {FAQ_TEASER.map(({ q, a }) => (
              <div key={q} className="flex items-start gap-3 p-5">
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="font-heading text-sm font-bold text-foreground">{q}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{a}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex justify-center">
            <Button variant="outline" render={<Link href="/faq" />} className="gap-2">
              See all FAQs
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-20 sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-5 rounded-3xl border border-primary/20 bg-primary/5 px-6 py-14 text-center">
          <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Set up your pharmacy in a few minutes.
          </h2>
          <p className="max-w-md text-sm text-muted-foreground sm:text-base">
            Free for 14 days. No card required, no commitment to start.
          </p>
          <Button size="lg" render={<Link href="/signup" />} className="gap-2">
            Start free trial
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto flex flex-col items-center gap-3 border-t border-border px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-8">
        <p>© {new Date().getFullYear()} RxSync</p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link href="/faq" className="underline-offset-2 hover:text-foreground hover:underline">
            FAQ
          </Link>
          <Link href="/terms" className="underline-offset-2 hover:text-foreground hover:underline">
            Terms
          </Link>
          <Link href="/privacy" className="underline-offset-2 hover:text-foreground hover:underline">
            Privacy
          </Link>
          <Link href="/refund-policy" className="underline-offset-2 hover:text-foreground hover:underline">
            Refund Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
