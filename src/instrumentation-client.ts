import * as Sentry from "@sentry/nextjs";

// No-ops safely if NEXT_PUBLIC_SENTRY_DSN is unset (dsn: undefined is a
// documented Sentry SDK no-op, not an error) — so this is safe to ship
// before a Sentry project/DSN exists, and starts reporting the moment the
// env var is filled in, no code change needed.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
