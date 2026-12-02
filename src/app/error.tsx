"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/actions/error-log";
import { classifyClientError, reloadOnceForNewBuild } from "@/lib/client-error-kind";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";

/**
 * Friendly fallback for any page that crashes while rendering (sits inside the root layout,
 * so the app's fonts, theme and translations still work). Reports the error to our own error
 * log so it shows up in /admin/errors, instead of the owner just seeing a blank screen.
 * The root layout itself is covered by global-error.tsx.
 */
export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("Common");

  useEffect(() => {
    // A tab opened before a deploy asks for code the new build doesn't have: one reload fixes it (no error screen, no
    // false bug). A dropped connection is not an app bug either: the retry screen stays, nothing is logged.
    const kind = classifyClientError(error);
    if (kind === "stale-build" && reloadOnceForNewBuild()) return;
    if (kind === "network") return;
    void reportClientError({
      source: "client",
      message: error.message || "Unknown error",
      stack: error.stack,
      digest: error.digest,
      path: typeof window !== "undefined" ? window.location.pathname : undefined,
    }).catch(() => {});
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 shadow-[0_2px_8px_rgba(15,23,42,0.05)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-400/15 text-warning">
          <TriangleAlert className="h-6 w-6" />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-lg font-bold">{t("errorTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("errorBody")}</p>
          {error.digest ? (
            <p className="text-xs text-muted-foreground">
              {t("errorRef")}: <span className="font-mono">{error.digest}</span>
            </p>
          ) : null}
        </div>
        <div className="flex w-full flex-col gap-2">
          <Button type="button" className="w-full gap-2" onClick={() => unstable_retry()}>
            <RefreshCw className="h-4 w-4" />
            {t("errorRetry")}
          </Button>
          <Button variant="outline" className="w-full" render={<Link href="/dashboard" />} nativeButton={false}>
            {t("errorHome")}
          </Button>
          <SupportWhatsAppLink variant="text" labelKey="supportReport" note={error.digest ? `Error ref: ${error.digest}` : "A page crashed."} className="mt-1 justify-center" />
        </div>
      </div>
    </div>
  );
}
