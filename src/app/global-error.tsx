"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/actions/error-log";
import { classifyClientError, reloadOnceForNewBuild } from "@/lib/client-error-kind";

// Only fires if the ROOT layout itself throws — everything else in this app
// has its own error.tsx/notFound() boundaries. Deliberately plain (inline
// styles, no Tailwind/next-intl dependency): this replaces the root layout
// entirely when active, so it can't lean on anything that layout normally
// provides (globals.css, the i18n provider) without risking a second
// failure on top of the first.
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    console.error("Root layout error:", error);
    // Same rules as app/error.tsx: reload once after a deploy; don't log a dropped connection as a bug.
    const kind = classifyClientError(error);
    if (kind === "stale-build" && reloadOnceForNewBuild()) return;
    if (kind === "network") return;
    void reportClientError({
      source: "global",
      message: error.message || "Unknown error",
      stack: error.stack,
      digest: error.digest,
      path: window.location.pathname,
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#f8fafc",
          color: "#0f172a",
        }}
      >
        <div style={{ textAlign: "center", padding: "2rem" }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "0.5rem" }}>
            Something went wrong
          </h1>
          <p style={{ color: "#5b5140", marginBottom: "1.5rem" }}>
            We&apos;ve been notified and are looking into it. Please try again.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: "#059669",
              color: "#fff",
              border: "none",
              borderRadius: "9999px",
              padding: "0.6rem 1.5rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload page
          </button>
        </div>
      </body>
    </html>
  );
}
