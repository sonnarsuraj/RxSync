import Link from "next/link";
import { LegalPageNav } from "@/components/legal-page-nav";

export const metadata = { title: "Refund Policy — RxSync" };

export default function RefundPolicyPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[720px] flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-foreground">
      <Link href="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
        ← RxSync
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">Refund &amp; Cancellation Policy</h1>
        <p className="text-xs text-muted-foreground">Last updated: 6 August 2026</p>
      </div>

      <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
        Draft placeholder — the exact refund window and payment-gateway details below need a real
        decision from you before this is accurate. Payment collection isn&apos;t wired up yet, so nothing
        here is being enforced automatically today.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">1. Free trial</h2>
        <p>
          Every new account starts with a 14-day free trial. No payment details are required to start
          a trial, and you will not be charged automatically when it ends — access simply pauses until
          you subscribe.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">2. Cancellation</h2>
        <p>
          You may cancel your subscription at any time by contacting us. Cancellation stops future
          billing; it does not retroactively refund the current billing period unless stated otherwise
          below.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">3. Refunds</h2>
        <p>
          If you believe you were charged in error, or cancel within <strong>[7]</strong> days of a
          renewal charge, contact us and we will review the request. Approved refunds are issued to
          the original payment method within a reasonable time. Refunds are not provided for partial
          use of a billing period outside the window above.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">4. Failed payments</h2>
        <p>
          If a renewal payment fails, we will notify you and allow a grace period to update your
          payment details before access is suspended.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">5. Your rights under Indian consumer law</h2>
        <p>
          Nothing in this policy limits your rights under the Consumer Protection Act, 2019, or the
          Consumer Protection (E-Commerce) Rules, 2020. If you believe a charge was unfair or
          deceptive, you may also pursue remedies available to you under that law in addition to
          contacting us directly.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">6. Contact</h2>
        <p>
          Billing questions or refund requests:{" "}
          <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">support.rxsync@gmail.com</a>
        </p>
      </section>

      <LegalPageNav current="/refund-policy" />
    </div>
  );
}
