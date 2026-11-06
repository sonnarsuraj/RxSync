import type { Metadata } from "next";
import Link from "next/link";
import { Check, ShieldCheck, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { WhatsAppIcon } from "@/components/support-whatsapp";
import { PLAN_PRICE } from "@/lib/plans";
import { jsonLd } from "@/lib/seo";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

const TITLE = "Looking for a Marg alternative? RxSync for medical stores";
const DESCRIPTION =
  "How RxSync compares in plain terms, what it does not do, and how to move your medicines, customers and suppliers from Marg or other billing software using Excel. 14-day free trial, no card.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/marg-alternative" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/marg-alternative", type: "article" },
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const CHECKLIST: [string, string][] = [
  ["What will you really pay?", "Ask for the full price: taxes, limits on bills or users, extra charges per user, and what renewal costs."],
  ["Where does it run?", "On one computer, or in a browser on any device? This decides whether you can check sales from your phone."],
  ["Which languages?", "Can your staff use it in Hindi or Marathi, or only English?"],
  ["Can you take your data out?", "You should be able to export your own medicines, customers and bills at any time."],
  ["Does it cover your rules?", "GST invoices and credit notes, the Schedule H register, batch and expiry tracking."],
  ["Who helps when you are stuck?", "Is there someone you can message the same day, in your language?"],
];

const DOES = [
  "Runs in a web browser on a computer, laptop, tablet or phone",
  "Billing with barcode scanning, A4 invoices and 80mm thermal receipts",
  "Stock by batch with expiry alerts, first-expiry-first-out, low-stock and reorder suggestions",
  "GST invoices, returns and credit notes, and the Schedule H/H1 register",
  "Udhaar ledger with payment promises and reminders, supplier payables and cheques",
  "Bills as PDF on WhatsApp, and your UPI QR printed on bills",
  "English, Hindi and Marathi, switched in one tap",
  "A daily cash book and a daily summary email",
];

const DOES_NOT = [
  "It needs an internet connection to work",
  "It has no built-in online store, bank integration or distributor-to-distributor ordering",
  "Staff, pharmacist and accountant logins are part of the 12-month plan, not the 6-month plan",
];

const STEPS: [string, string][] = [
  ["Export your lists", "In your old software, save your medicine list, customers and suppliers as an Excel or CSV file. Look for an export or report-to-Excel option."],
  ["Start the free trial", "Sign up with your email. No card is asked for, and every feature is available for 14 days."],
  ["Upload the files", "RxSync matches the columns, shows what it will import, and only saves when you confirm. Opening stock and old udhaar balances can come across too. Supplier bills can be uploaded from Excel."],
  ["Run both for a few days", "Bill in both while you check the numbers. Move over completely when you are comfortable. Importing only reads your file, so nothing changes in your old software."],
];

const FAQ: [string, string][] = [
  ["Is RxSync the same as Marg?", "No. They are different products from different companies. RxSync is not affiliated with or endorsed by Marg ERP. This page exists to help owners who are comparing options or moving over."],
  ["Can I bring my data from Marg?", "Yes, through Excel or CSV. Export your medicine, customer and supplier lists from your old software and upload them. RxSync reads the file only; it does not connect to the old software."],
  ["What does RxSync cost?", `A 14-day free trial with every feature and no card. Then ${inr(PLAN_PRICE["6m"])} for 6 months or ${inr(PLAN_PRICE["12m"])} for 12 months, one payment each. No GST is charged for now.`],
  ["Does RxSync work without internet?", "No. RxSync is cloud-based and needs a connection. If your shop's internet is unreliable, tell us during the trial and test it at your counter first."],
];

export default function MargAlternativePage() {
  const wa = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, "Hi RxSync, I use another billing software and want to move my data. Can you help?");
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const cta = "inline-flex items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:brightness-105";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqLd) }} />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label="RxSync home">
            <BrandLogo size="md" />
          </Link>
          <Link href="/signup" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            Start free trial
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-14">
        <section className="flex flex-col gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">For medical store owners</p>
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Looking for a Marg alternative?</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            If you are comparing pharmacy billing software, or thinking of moving from Marg or another system, this page says what RxSync does,
            what it does not do, and how to move your data without starting from zero.
          </p>
          <p className="text-xs text-muted-foreground">
            Marg is a trademark of its owner. RxSync is not affiliated with or endorsed by Marg ERP. We describe only RxSync here.
          </p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold sm:text-2xl">What to compare in any pharmacy software</h2>
          <p className="text-sm text-muted-foreground">Six questions worth asking every vendor, including us.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {CHECKLIST.map(([q, a]) => (
              <li key={q} className="rounded-xl border border-border bg-card p-4">
                <p className="text-sm font-semibold">{q}</p>
                <p className="mt-1 text-sm text-muted-foreground">{a}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold sm:text-2xl">What RxSync does</h2>
          <ul className="flex flex-col gap-2">
            {DOES.map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <h3 className="mt-2 font-heading text-lg font-semibold">What it does not do</h3>
          <ul className="flex flex-col gap-2">
            {DOES_NOT.map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <X className="mt-0.5 size-4 shrink-0" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold sm:text-2xl">Price</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Free trial</p>
              <p className="font-heading text-2xl font-bold">₹0</p>
              <p className="mt-1 text-sm text-muted-foreground">14 days, every feature, no card</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">6 months</p>
              <p className="font-heading text-2xl font-bold">{inr(PLAN_PRICE["6m"])}</p>
              <p className="mt-1 text-sm text-muted-foreground">One payment, owner login</p>
            </div>
            <div className="rounded-xl border-2 border-primary/50 bg-card p-4">
              <p className="text-xs text-muted-foreground">12 months</p>
              <p className="font-heading text-2xl font-bold">{inr(PLAN_PRICE["12m"])}</p>
              <p className="mt-1 text-sm text-muted-foreground">One payment, includes staff logins</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Prices as shown in the pricing section of our home page. No GST is charged for now.</p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold sm:text-2xl">How to move over</h2>
          <ol className="flex flex-col gap-3">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-3 rounded-xl border border-border bg-card p-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{i + 1}</span>
                <div>
                  <p className="text-sm font-semibold">{t}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{d}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            Not sure how to export? Message us and we will help you through it.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            <Link href="/signup" className={cta}>
              Start your 14-day free trial
            </Link>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#128C7E] hover:underline">
              <WhatsAppIcon className="size-4 shrink-0" />
              Ask us on WhatsApp
            </a>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-xl font-semibold sm:text-2xl">Questions</h2>
          {FAQ.map(([q, a]) => (
            <div key={q} className="rounded-xl border border-border bg-card p-4">
              <p className="text-sm font-semibold">{q}</p>
              <p className="mt-1 text-sm text-muted-foreground">{a}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted-foreground sm:px-6">
          <span>© RxSync</span>
          <nav className="flex gap-4">
            <Link href="/" className="hover:underline">Home</Link>
            <Link href="/terms" className="hover:underline">Terms</Link>
            <Link href="/privacy" className="hover:underline">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
