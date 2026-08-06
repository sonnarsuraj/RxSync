import Link from "next/link";
import { LegalPageNav } from "@/components/legal-page-nav";

export const metadata = { title: "Terms of Service — RxSync" };

export default function TermsPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[720px] flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-foreground">
      <Link href="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
        ← RxSync
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">Terms of Service</h1>
        <p className="text-xs text-muted-foreground">Last updated: 6 August 2026</p>
      </div>

      <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
        Draft placeholder — replace [Company Legal Name], [Registered Address], and [City] below with
        your actual registered business details, and have this reviewed by a lawyer before relying on
        it. Grounded in what RxSync actually does today, but this is not a substitute for legal advice.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">1. Who this agreement is with</h2>
        <p>
          These Terms of Service (&quot;Terms&quot;) govern access to and use of RxSync (&quot;Service&quot;),
          operated by <strong>[Company Legal Name]</strong>, <strong>[Registered Address]</strong>
          (&quot;we&quot;, &quot;us&quot;). By creating an account or using the Service, you (&quot;Customer&quot;,
          &quot;you&quot;) agree to these Terms on behalf of yourself and the pharmacy or business you represent.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">2. The Service</h2>
        <p>
          RxSync is a subscription pharmacy management platform providing inventory, billing,
          purchases, customer/supplier ledgers, and reporting tools for a single store per account
          unless otherwise agreed in writing. We may add, change, or remove features over time.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">3. Free trial and subscription</h2>
        <p>
          New accounts receive a 14-day free trial. Continued access after the trial requires an
          active paid subscription. We do not require payment details to start a trial. Pricing and
          billing cadence will be presented before any charge is made.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">4. Your data</h2>
        <p>
          You retain ownership of the inventory, sales, customer, and business data you enter into
          RxSync (&quot;Customer Data&quot;). We process it only to provide the Service to you, as described
          in our <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>.
          You are responsible for the accuracy of Customer Data you enter, including pricing, GST
          rates, and stock figures — RxSync performs calculations based on what you provide but does
          not independently verify them against your actual physical stock or applicable tax law.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">5. Account responsibilities</h2>
        <p>
          You are responsible for maintaining the confidentiality of your login credentials and for
          all activity under your account, including staff accounts you create. Notify us promptly of
          any unauthorized access.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">6. Acceptable use</h2>
        <p>
          You agree not to use the Service for any unlawful purpose, to attempt to access another
          store&apos;s data, to reverse-engineer the Service, to probe or test its security without our
          written permission, or to interfere with its normal operation. We may investigate and act on
          suspected violations, including suspending the account involved.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">7. Suspension and termination</h2>
        <p>
          We may suspend or terminate access for non-payment, breach of these Terms, or suspected
          fraudulent or unlawful use. You may cancel your subscription at any time; see our{" "}
          <Link href="/refund-policy" className="underline underline-offset-2">Refund Policy</Link>{" "}
          for what happens to charges already made. On termination, we retain Customer Data for a
          reasonable period to allow export, after which it may be deleted.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">8. Intellectual property</h2>
        <p>
          The Service — its software, design, branding, and underlying technology — is owned by
          [Company Legal Name] and protected by applicable intellectual property law. These Terms grant
          you a limited, non-exclusive, non-transferable right to use the Service for your own business
          operations; they do not transfer any ownership of the Service to you. Customer Data remains
          yours, as described in Section 4.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">9. Availability and limitation of liability</h2>
        <p>
          The Service is provided on an &quot;as is&quot; basis without warranty of uninterrupted or error-free
          operation. To the maximum extent permitted by law, we are not liable for indirect, incidental,
          or consequential damages, including loss of profits or data, arising from use of the Service.
          Nothing in these Terms limits liability that cannot be limited under applicable law.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">10. Indemnification</h2>
        <p>
          You agree to indemnify and hold [Company Legal Name] harmless from any claim, loss, or
          expense (including reasonable legal fees) arising from your use of the Service in violation of
          these Terms, your Customer Data, or your breach of applicable law — including pharmacy
          licensing, drug sale regulations, and tax obligations, which remain entirely your
          responsibility as the business operator.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">11. Force majeure</h2>
        <p>
          Neither party is liable for delay or failure to perform caused by events beyond reasonable
          control — including internet or infrastructure outages at our hosting providers, natural
          disaster, or government action — for as long as that event continues.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">12. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. Material changes will be communicated via the
          Service or by email before taking effect. Continued use after changes take effect means you
          accept the updated Terms.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">13. Dispute resolution and governing law</h2>
        <p>
          These Terms are governed by the laws of India. Any dispute will first be attempted to be
          resolved through good-faith discussion; if unresolved within 30 days, either party may pursue
          it in the courts of [City], India, which have exclusive jurisdiction.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">14. Severability and entire agreement</h2>
        <p>
          If any provision of these Terms is found unenforceable, the remaining provisions continue in
          full force. These Terms, together with the Privacy Policy and Refund Policy, form the entire
          agreement between you and us regarding the Service, superseding any prior understanding.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">15. Contact</h2>
        <p>
          Questions about these Terms:{" "}
          <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">support.rxsync@gmail.com</a>
        </p>
      </section>

      <LegalPageNav current="/terms" />
    </div>
  );
}
