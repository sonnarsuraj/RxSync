import Link from "next/link";

export const metadata = { title: "Privacy Policy — RxSync" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[720px] flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-foreground">
      <Link href="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
        ← RxSync
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">Privacy Policy</h1>
        <p className="text-xs text-muted-foreground">Last updated: 5 August 2026</p>
      </div>

      <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
        Draft placeholder — replace [Company Legal Name] / [Registered Address] with your actual
        registered business details, and have this reviewed by a lawyer before relying on it,
        especially given the health-adjacent nature of pharmacy billing data.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">1. What this covers</h2>
        <p>
          This Privacy Policy explains what data <strong>[Company Legal Name]</strong> (&quot;we&quot;)
          collects through RxSync and how we use it. It applies to store owners, staff accounts, and
          the customer/supplier records entered into the Service.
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
        <p><strong>Usage data:</strong> basic access logs (sign-in times, IP address) for security purposes.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">3. How we use it</h2>
        <p>
          To provide the Service (billing, inventory, reporting), to authenticate accounts, to
          communicate service-related and billing notices, and to improve the product. We do not sell
          Customer Data.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">4. Where it&apos;s stored</h2>
        <p>
          Data is stored with our infrastructure providers — Supabase (database, authentication) and
          Vercel (application hosting). Each store&apos;s data is isolated from every other store at the
          database level (row-level security); staff accounts only see their own store&apos;s data,
          scoped by role.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">5. Data retention</h2>
        <p>
          We retain Customer Data for as long as your account is active, and for a reasonable period
          after cancellation to allow you to request an export, after which it may be deleted.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">6. Your rights</h2>
        <p>
          You may request a copy or deletion of your account&apos;s data by contacting us. Deleting an
          account does not automatically delete records you are legally required to retain (e.g. GST
          invoicing records) — that retention obligation is yours as the business owner, not ours.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">7. Cookies</h2>
        <p>
          RxSync uses a session cookie to keep you signed in and a cookie to remember your language
          preference. We do not use third-party advertising or tracking cookies.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">8. Changes to this policy</h2>
        <p>We may update this policy from time to time; material changes will be communicated before taking effect.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-base font-semibold">9. Contact</h2>
        <p>
          Privacy questions or data requests:{" "}
          <a href="mailto:support.rxsync@gmail.com" className="underline underline-offset-2">support.rxsync@gmail.com</a>
        </p>
      </section>
    </div>
  );
}
