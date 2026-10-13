import Link from "next/link";
import { LegalPageNav } from "@/components/legal-page-nav";
import { MRR_PER_PRO, PLAN_PRICE, YEARLY_SAVING, inr } from "@/lib/plans";

export const metadata = { title: "FAQ — RxSync" };

type FaqItem = { q: string; a: React.ReactNode };
type FaqSection = { title: string; items: FaqItem[] };

const SECTIONS: FaqSection[] = [
  {
    title: "Getting started",
    items: [
      {
        q: "What is RxSync?",
        a: "RxSync is a pharmacy management platform for Indian medical stores — inventory, GST billing, purchases, customer credit (udhaar) tracking, supplier payables, and reporting, all in one place.",
      },
      {
        q: "Is there a free trial?",
        a: "Yes — every new store gets a 14-day free trial with full access, no credit card required. You'll see exactly how many days are left in your profile menu and Settings at any time.",
      },
      {
        q: "What happens when my trial ends?",
        a: "Access pauses until you subscribe — nothing is charged automatically, since we don't collect payment details during the trial. You can contact us any time before or after the trial ends to choose a 6-month or 12-month plan.",
      },
      {
        q: "What do the 6-month and 12-month plans cost, and how do they differ?",
        // Prices come from lib/plans.ts so this answer can never drift from the pricing page.
        a: `Both plans include every feature. The 6-month plan is ${inr(PLAN_PRICE["6m"])} + GST and the 12-month plan is ${inr(PLAN_PRICE["12m"])} + GST (about ${inr(MRR_PER_PRO)} a month before GST, and ${inr(YEARLY_SAVING)} less than two 6-month plans). The only differences are devices and staff logins: the 6-month plan lets the owner log in on 1 computer + 1 phone or tablet at a time and has no staff logins; the 12-month plan allows 2 computers + 1 phone or tablet at a time and includes staff, pharmacist and accountant logins.`,
      },
      {
        q: "Can I use RxSync in Hindi or Marathi?",
        a: "Yes — the whole app switches language instantly from the profile menu, in English, Hindi, and Marathi.",
      },
    ],
  },
  {
    title: "Features",
    items: [
      {
        q: "Can multiple staff members use one store account?",
        a: "Yes, on the 12-month plan (and during the free trial). The owner can add staff logins with roles — Pharmacist, Accountant, or Staff — each shaped around what that role actually needs to do at the counter. Every staff login works on one device at a time. The 6-month plan is for the owner's login only.",
      },
      {
        q: "Can I use RxSync on more than one device at the same time?",
        a: "Yes, within your plan: the owner login works on 1 computer + 1 phone or tablet (6-month plan) or 2 computers + 1 phone or tablet (12-month plan). If you sign in somewhere that is already in use, RxSync shows which device has the slot and lets you end that session and continue on the new one. You can also sign a device out any time from Settings → Security & Password.",
      },
      {
        q: "Does RxSync calculate GST for me?",
        a: "Yes. GST is calculated per medicine at the correct slab (0%, 5%, or 18% for medical products), and CGST/SGST are worked out automatically on every sale and purchase.",
      },
      {
        q: "Can I track customer credit (udhaar)?",
        a: "Yes — each customer has a running credit balance, an optional credit limit that blocks further udhaar sales once reached, and a full ledger showing every bill and payment with a running balance, so you can see exactly what was owed and paid after each transaction.",
      },
      {
        q: "Can I bring in my existing medicine list from Excel?",
        a: "Yes — the Inventory page has a bulk import tool that reads an Excel or CSV file, automatically matches your columns to the right fields, and lets you fix anything it couldn't guess before importing.",
      },
      {
        q: "Does RxSync warn me about expiring stock?",
        a: "Yes — Reports and the Dashboard both surface batches expiring soon, so you can act before stock goes to waste.",
      },
      {
        q: "Can I track what I owe my suppliers?",
        a: "Yes — supplier payable balances work the same way as customer credit, with a full ledger of purchases and payments made.",
      },
      {
        q: "Can I give a free item on a sale, or get free stock from a supplier?",
        a: "Yes to both, and RxSync keeps the accounting correct either way — a free unit given to a customer still counts as a real cost to you (since you paid for it when you bought it), and free stock you receive from a supplier is costed correctly across everything you received, not charged at the full paid rate.",
      },
    ],
  },
  {
    title: "Data & security",
    items: [
      {
        q: "Is my data safe from other stores using RxSync?",
        a: "Yes — every store's data is isolated at the database level, not just hidden in the app's interface. Staff can only ever see their own store's data.",
      },
      {
        q: "Is my data backed up?",
        a: "Your data is stored with our infrastructure providers' standard reliability. If you'd like details on backup frequency for your plan, contact us directly.",
      },
      {
        q: "What happens to my data if I cancel?",
        a: "Your data stays available for a reasonable period after cancellation so you can export it, after which it may be deleted. See our Privacy Policy for the full details.",
      },
    ],
  },
  {
    title: "Billing & support",
    items: [
      {
        q: "How do I cancel my subscription?",
        a: "Contact us any time and we'll process the cancellation.",
      },
      {
        q: "How do I report a bug or suggest something?",
        a: "Use \"Send feedback\" in your profile menu — attach a screenshot or short video if it helps explain the issue. You can track its status and see our reply any time from \"My feedback\" in the same menu.",
      },
      {
        q: "Who do I contact for help?",
        a: (
          <>
            Email us any time at{" "}
            <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">
              support.rxsync@gmail.com
            </a>
            .
          </>
        ),
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[720px] flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-foreground">
      <Link href="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
        ← RxSync
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">Frequently Asked Questions</h1>
        <p className="text-xs text-muted-foreground">Last updated: 6 August 2026</p>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="font-heading text-base font-semibold">{section.title}</h2>
          <div className="flex flex-col gap-2">
            {section.items.map((item) => (
              <details
                key={item.q}
                className="group rounded-lg border border-border bg-card px-4 py-3 open:pb-3"
              >
                <summary className="cursor-pointer list-none font-medium text-foreground marker:content-none">
                  <span className="flex items-center justify-between gap-3">
                    {item.q}
                    <span className="shrink-0 text-muted-foreground transition-transform group-open:rotate-45">+</span>
                  </span>
                </summary>
                <p className="mt-2 text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      <LegalPageNav current="/faq" />
    </div>
  );
}
