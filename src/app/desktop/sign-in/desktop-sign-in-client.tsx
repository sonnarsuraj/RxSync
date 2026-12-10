"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { firebaseAuth, googleAuthProvider } from "@/lib/firebase/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function DesktopSignInClient({ state }: { state: string }) {
  const t = useTranslations("Desktop");
  const tAuth = useTranslations("Auth");
  const [status, setStatus] = useState<"idle" | "working" | "done" | "error">("idle");
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validState = /^[a-zA-Z0-9_-]{16,128}$/.test(state);

  async function handleContinue() {
    if (!validState) return;
    setStatus("working");
    setErrorMsg(null);
    try {
      const result = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.idToken) {
        throw new Error("missing_token");
      }

      const res = await fetch("/api/desktop/auth-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: credential.idToken, state }),
      });
      const json = (await res.json()) as { redirectUrl?: string; error?: string };
      if (!res.ok || !json.redirectUrl) {
        throw new Error(json.error ?? "authFailed");
      }

      setRedirectUrl(json.redirectUrl);
      setStatus("done");
      window.location.href = json.redirectUrl;
    } catch (err) {
      const code = err instanceof Object && "code" in err ? (err as { code: string }).code : undefined;
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setStatus("idle");
        return;
      }
      setStatus("error");
      setErrorMsg(t("signInBrowserError"));
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md border-border">
        <CardHeader className="items-center text-center">
          <div className="mb-2">
            <BrandLogo />
          </div>
          <CardTitle className="font-heading text-xl">{t("signInBrowserTitle")}</CardTitle>
          <CardDescription>{t("signInBrowserSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!validState ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-center text-xs text-destructive">
              {t("signInBrowserInvalid")}
            </p>
          ) : status === "done" && redirectUrl ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                {t("signInBrowserDone")}
              </p>
              <a
                href={redirectUrl}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {t("openDesktopApp")}
              </a>
            </div>
          ) : (
            <>
              <Button
                type="button"
                onClick={handleContinue}
                disabled={status === "working"}
                loading={status === "working"}
                className="h-11 w-full rounded-xl font-bold text-sm"
              >
                {tAuth("continueWithGoogle")}
              </Button>
              {status === "error" && errorMsg ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-center text-xs text-destructive">
                  {errorMsg}
                </p>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
