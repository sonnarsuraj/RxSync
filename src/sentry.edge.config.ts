import * as Sentry from "@sentry/nextjs";

// Runs in the edge runtime — this app's proxy.ts (middleware) executes here,
// so this is what would catch an error thrown inside the auth/billing-gate
// redirect logic before it ever reaches a page.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
});
