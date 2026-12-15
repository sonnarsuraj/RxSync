import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  : "";
const supabaseWsOrigin = supabaseOrigin.replace(/^http/, "ws");

const isDev = process.env.NODE_ENV !== "production";

const firebaseAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
  ? `https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}`
  : "";

const baseCspRules = [
  "default-src 'self'",
  // 'unsafe-eval' is only needed in dev (React's dev-mode debugging/HMR uses
  // eval()); production builds never need it, so keep prod strictly without it.
  // https://apis.google.com: Firebase Auth's signInWithPopup loads Google's
  // gapi loader script from here for the Google Sign-In popup flow.
  `script-src 'self' 'unsafe-inline' https://apis.google.com https://checkout.razorpay.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin} https://*.razorpay.com`,
  "font-src 'self' https://*.razorpay.com",
  // Firebase Auth's popup flow opens a hidden same-origin-to-Firebase iframe
  // (<project>.firebaseapp.com/__/auth/iframe) to relay the sign-in result
  // back to this page — without this, the popup completes on Google's side
  // but the promise from signInWithPopup() never resolves.
  `frame-src 'self' ${firebaseAuthDomain} https://accounts.google.com https://api.razorpay.com https://checkout.razorpay.com`,
  // *.razorpay.com: Razorpay Standard Checkout (script, payment iframe, its own API calls, logos).
  // Open Food Facts / Open Beauty Facts: the barcode auto-fill lookup
  // (src/lib/barcode-lookup.ts) fetches these directly from the browser.
  // apis.google.com/www.googleapis.com/identitytoolkit.googleapis.com/
  // securetoken.googleapis.com: Firebase Auth's REST calls for Google
  // sign-in and session token refresh.
  `connect-src 'self' ${supabaseOrigin} ${supabaseWsOrigin} https://world.openfoodfacts.org https://world.openbeautyfacts.org https://apis.google.com https://www.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.razorpay.com https://checkout.razorpay.com https://lumberjack.razorpay.com`,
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
  // Google Sign-In's popup flow (signInWithPopup) needs the opener (this
  // page) to keep a live reference to the popup it opened — Firebase uses
  // window.closed polling plus postMessage to learn the sign-in finished.
  // The stricter `same-origin` COOP (Next.js/Vercel's default posture)
  // severs that reference: Google's side completes and the popup closes
  // fine, but this page never finds out, so the button spins forever.
  // `same-origin-allow-popups` keeps COOP's cross-origin isolation for
  // everything else while carving out exactly that one exception.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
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
  images: {
    qualities: [75, 95],
  },
  // Free bill OCR (src/lib/bill-ocr/read.ts). Tesseract runs its engine in a worker thread loaded from a file path,
  // which the bundler cannot follow, so the package stays a plain node_module and its runtime files are listed for
  // the scan route by hand: the worker script and its requires, the LSTM-only wasm builds (we use OEM 1), and the
  // English model.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core", "sharp"],
  outputFileTracingIncludes: {
    "/api/purchases/scan-bill": [
      "./node_modules/tesseract.js/package.json",
      "./node_modules/tesseract.js/src/**/*",
      "./node_modules/tesseract.js-core/package.json",
      "./node_modules/tesseract.js-core/tesseract-core*lstm*",
      "./node_modules/wasm-feature-detect/**/*",
      "./node_modules/zlibjs/**/*",
      "./node_modules/bmp-js/**/*",
      "./node_modules/is-url/**/*",
      "./node_modules/regenerator-runtime/**/*",
      "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/**/*",
    ],
  },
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
