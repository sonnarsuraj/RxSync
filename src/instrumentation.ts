import type { Instrumentation } from "next";

/**
 * Captures unhandled SERVER errors (render, route handlers, server actions) into our own
 * error log (see src/lib/error-log.ts). Deliberately tiny: the previous Sentry setup made
 * every cold start and dev compile slow, which is why it was removed.
 *
 * Only runs in production by default so local development doesn't fill the production
 * database; set ERROR_LOG_IN_DEV=1 to test it locally.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  // Next's documented pattern: node-only code is imported only inside this positive runtime check,
  // so the edge bundle of this file never tries to include `node:crypto` / the service-role client.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV !== "production" && process.env.ERROR_LOG_IN_DEV !== "1") return;

    const error = err as { message?: string; stack?: string; digest?: string } | null;
    const message = error?.message ? String(error.message) : String(err);
    // Redirects and not-found are control flow, not failures.
    if (error?.digest?.startsWith("NEXT_REDIRECT") || error?.digest?.startsWith("NEXT_HTTP_ERROR_FALLBACK")) return;

    const { logError } = await import("./lib/error-log");
    const ua = request.headers["user-agent"];
    await logError({
      source: "server",
      message,
      stack: error?.stack ?? null,
      digest: error?.digest ?? null,
      path: `${request.method} ${request.path} (${context.routePath})`,
      userAgent: Array.isArray(ua) ? ua[0] : ua,
    });
  }
};
