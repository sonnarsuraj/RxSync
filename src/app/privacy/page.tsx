import Link from "next/link";
import { LegalPageNav } from "@/components/legal-page-nav";

export const metadata = { title: "Privacy Policy — RxSync" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[720px] flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-foreground">
      <Link href="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
        ← RxSync
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">Privacy Policy</h1>
        <p className="text-xs text-muted-foreground">Last updated: 6 August 2026</p>
      </div>

      <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
        Draft placeholder — replace [Company Legal Name], [Registered Address], and the Grievance
        Officer details below with your actual registered business and appointee, and have this
        reviewed by a lawyer before relying on it, especially given the health-adjacent nature of
        pharmacy billing data.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">1. What this covers</h2>
        <p>
          This Privacy Policy explains what data <strong>[Company Legal Name]</strong> (&quot;we&quot;, the
          &quot;Data Fiduciary&quot; under India&apos;s Digital Personal Data Protection Act, 2023) collects
          through RxSync and how we use it. It applies to store owners, staff accounts, and the
          customer/supplier records entered into the Service.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">2. Data we collect</h2>
        <p><strong>Account data:</strong> name, email, phone, and store details you provide at signup.</p>
        <p>
          <strong>Business data you enter:</strong> inventory and batch records, sales and purchase
          transactions, customer and supplier records (including phone numbers and running credit/
          payable balances), and whether a sale required a prescription. RxSync does not currently
          store uploaded prescription images — only a yes/no flag on the sale record.
        </p>
        <p>
          <strong>Support data:</strong> if you use the in-app feedback feature, the title, description,
          and any screenshot or video you choose to attach.
        </p>
        <p><strong>Usage data:</strong> basic access logs (sign-in times, IP address) for security purposes.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">3. How we use it, and our legal basis</h2>
        <p>
          We process this data to provide the Service (billing, inventory, reporting), to authenticate
          accounts, to communicate service-related and billing notices, to respond to support requests,
          and to improve the product. Our basis for processing is your consent, given when you create an
          account and agree to these terms, and the necessity of processing to perform our contract with
          you. We do not sell Customer Data.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">4. Where it&apos;s stored, and who else can see it</h2>
        <p>
          Data is stored with our infrastructure providers — Supabase (database, authentication, file
          storage) and Vercel (application hosting) — who act as our data processors and are bound to
          use it only to provide their service to us. Each store&apos;s data is isolated from every other
          store at the database level (row-level security); staff accounts only see their own store&apos;s
          data, scoped by role. We do not share Customer Data with any other third party except as
          required by law.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">5. Security measures</h2>
        <p>
          Access to your store&apos;s data is enforced at the database level, not just in the application —
          every table is protected by row-level security policies scoped to your account. Passwords are
          never stored in plain text (handled entirely by our authentication provider). Administrative
          access used for support is logged and limited to what&apos;s needed to resolve your request. No
          system is perfectly secure, and we cannot guarantee absolute security, but we take reasonable
          technical and organizational measures appropriate to the sensitivity of the data involved.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">6. Data breach notification</h2>
        <p>
          If we become aware of a breach affecting your personal data, we will notify you without undue
          delay, along with the nature of the breach and steps taken in response, consistent with our
          obligations under applicable Indian data protection law.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">7. Data retention</h2>
        <p>
          We retain Customer Data for as long as your account is active, and for a reasonable period
          after cancellation to allow you to request an export, after which it may be deleted.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">8. Your rights as a Data Principal</h2>
        <p>
          Under the Digital Personal Data Protection Act, 2023, you have the right to: access a summary
          of the personal data we hold about you, request correction or erasure of it, withdraw consent
          at any time (which may limit or end your ability to use the Service), nominate another
          individual to exercise these rights on your behalf in the event of death or incapacity, and
          file a grievance with us (Section 9) before escalating to the Data Protection Board of India.
          Deleting an account does not automatically delete records you are legally required to retain
          (e.g. GST invoicing records) — that retention obligation is yours as the business owner, not
          ours.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">9. Grievance Officer</h2>
        <p>
          In accordance with the Information Technology Act, 2000 and rules made thereunder, the
          Grievance Officer for RxSync is:
        </p>
        <p>
          <strong>[Grievance Officer Name]</strong>
          <br />
          [Company Legal Name]
          <br />
          [Registered Address]
          <br />
          Email:{" "}
          <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">support.rxsync@gmail.com</a>
        </p>
        <p>We aim to acknowledge grievances within 24 hours and resolve them within 15 days of receipt.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">10. Cookies</h2>
        <p>
          RxSync uses a session cookie to keep you signed in and a cookie to remember your language
          preference. We do not use third-party advertising or tracking cookies.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">11. Children&apos;s privacy</h2>
        <p>
          RxSync is a business tool intended for use by adults operating a pharmacy or medical store. We
          do not knowingly collect personal data from children.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">12. Changes to this policy</h2>
        <p>We may update this policy from time to time; material changes will be communicated before taking effect.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">13. Contact</h2>
        <p>
          Privacy questions or data requests:{" "}
          <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">support.rxsync@gmail.com</a>
        </p>
      </section>

      <LegalPageNav current="/privacy" />
    </div>
  );
}
