import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  : "";
const supabaseWsOrigin = supabaseOrigin.replace(/^http/, "ws");

const isDev = process.env.NODE_ENV !== "production";

const baseCspRules = [
  "default-src 'self'",
  // 'unsafe-eval' is only needed in dev (React's dev-mode debugging/HMR uses
  // eval()); production builds never need it, so keep prod strictly without it.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin}`,
  "font-src 'self'",
  // Open Food Facts / Open Beauty Facts: the barcode auto-fill lookup
  // (src/lib/barcode-lookup.ts) fetches these directly from the browser.
  `connect-src 'self' ${supabaseOrigin} ${supabaseWsOrigin} https://world.openfoodfacts.org https://world.openbeautyfacts.org`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
];

const csp = [...baseCspRules, "frame-ancestors 'none'"].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

// The invoice page needs to be frameable by RxSync's own JS: the "Share as
// PDF on WhatsApp" flow (invoice-pdf.ts) snapshots this exact page from an
// off-screen same-origin iframe to build the PDF, reusing its layout instead
// of duplicating it. The blanket `frame-ancestors 'none'` / `X-Frame-Options:
// DENY` above silently blocks ANY iframe load of ANY route, including from
// our own code — the iframe just sits on about:blank forever with no error,
// which is what caused the "Invoice content did not render" bug. Scoped to
// 'self' (same-origin only), not fully open — a third-party site still can't
// frame this page, only RxSync's own pages can.
const frameableCsp = [...baseCspRules, "frame-ancestors 'self'"].join("; ");
const invoiceFrameHeaders = [
  { key: "Content-Security-Policy", value: frameableCsp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      // Must come after the general rule above — Next.js applies header sets
      // in array order, and a later entry's value wins over an earlier one
      // for the same header key on a matching path.
      {
        source: "/dashboard/sales/:id/invoice",
        headers: invoiceFrameHeaders,
      },
      {
        source: "/dashboard/customers/:id/receipt/:txId",
        headers: invoiceFrameHeaders,
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
