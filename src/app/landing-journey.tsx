const STEPS = [
  { label: "Sign up", detail: "Free 14-day trial, no card needed" },
  { label: "Set up your store", detail: "GSTIN, invoice branding, bank details" },
  { label: "Add your medicines", detail: "Type them in, or import your whole stock list from Excel" },
  { label: "Bill at the counter", detail: "Scan a barcode, FEFO picks the right batch, GST works itself out" },
  { label: "Track & file", detail: "Daily collections, gross profit, GSTR-1/3B ready when your CA calls" },
];

/**
 * The "journey" as a printed receipt strip — each line animates in with a
 * staggered delay (like a receipt printer feeding paper) rather than a
 * generic scroll-fade. Ties directly to what this product actually prints
 * every day, not a decorative timeline borrowed from any other SaaS page.
 * Pure CSS animation (see .receipt-line in globals.css) — no client JS,
 * no scroll-observer gate, so the content is never at risk of being stuck
 * invisible.
 */
export function LandingJourney() {
  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div className="relative rounded-2xl bg-card shadow-[0_12px_40px_-12px_rgba(51,41,28,0.25)]">
        {/* Perforated top edge */}
        <div className="flex justify-between overflow-hidden rounded-t-2xl px-3 pt-1.5" aria-hidden="true">
          {Array.from({ length: 16 }).map((_, i) => (
            <span key={i} className="h-3 w-3 shrink-0 rounded-full bg-background" />
          ))}
        </div>

        <div className="flex flex-col gap-0.5 px-6 py-6 sm:px-8">
          <p className="mb-3 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            * * * how rxsync works * * *
          </p>
          {STEPS.map((step, i) => (
            <div
              key={step.label}
              className="receipt-line flex flex-col gap-0.5 border-b border-dashed border-border py-3 last:border-b-0"
              style={{ animationDelay: `${i * 150}ms` }}
            >
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
                <span className="font-heading text-sm font-bold text-foreground">{step.label}</span>
                <span className="translate-y-[-3px] flex-1 border-b border-dotted border-border/80" aria-hidden="true" />
                <span className="text-success">✓</span>
              </div>
              <p className="pl-6 text-xs leading-snug text-muted-foreground">{step.detail}</p>
            </div>
          ))}
        </div>

        {/* Perforated bottom edge */}
        <div className="flex justify-between overflow-hidden rounded-b-2xl px-3 pb-1.5" aria-hidden="true">
          {Array.from({ length: 16 }).map((_, i) => (
            <span key={i} className="h-3 w-3 shrink-0 rounded-full bg-background" />
          ))}
        </div>
      </div>
    </div>
  );
}
