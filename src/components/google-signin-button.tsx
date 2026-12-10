"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider } from "firebase/auth";
import { firebaseAuth, googleAuthProvider } from "@/lib/firebase/client";
import { createClient } from "@/lib/supabase/client";
import { logGoogleSignIn } from "@/lib/actions/auth";
import { isSafeRedirectPath } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// Races a promise against a timeout so a hung request can never leave the
// button spinning forever with no feedback — the original promise keeps
// running in the background either way (there's no real way to cancel a
// fetch from here), this just stops *waiting* on it after `ms`.
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed-out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47c-.28 1.5-1.13 2.78-2.4 3.63v3.02h3.89c2.28-2.1 3.59-5.19 3.59-8.84Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.89-3.02c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.95H1.26v3.11C3.24 21.3 7.28 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.61H1.26A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.26 5.39l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0 7.28 0 3.24 2.7 1.26 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

// Shared by both /login and /signup — same button, same behavior, because
// which page you clicked it from doesn't matter: the destination is decided
// entirely server-side by whether a `profiles` row exists yet (existing
// owner/staff → straight to their dashboard, brand-new email → /onboarding
// to collect what Google can't supply). See src/app/onboarding/.
export function GoogleSignInSection({ next }: { next?: string }) {
  const t = useTranslations("Auth");
  const [pending, setPending] = useState(false);
  // "timeout" gets its own message: we know from a real incident that a
  // timeout here can still mean the sign-in actually succeeded (the session
  // was set, only this page's own JS never found out) — telling someone
  // "failed, try again" in that case would send them to retry a signup that
  // already went through, when refreshing is what they actually need.
  const [errorKind, setErrorKind] = useState<"none" | "failed" | "timeout">("none");
  // Avoids a double-run under React 18/19 Strict Mode's dev-only
  // mount→unmount→remount, which would otherwise call getRedirectResult()
  // twice for the same pending result.
  const redirectCheckStarted = useRef(false);

  // Firebase handles the Google popup/redirect + identity; the ID token it
  // returns is then handed to Supabase (signInWithIdToken) so the resulting
  // session is a normal Supabase auth.users session — everything downstream
  // (profiles, RLS, dashboard/layout.tsx's onboarding gate) works exactly as
  // it does for a password sign-in, with no server-side OAuth callback route
  // needed either way.
  async function completeSignIn(idToken: string) {
    const supabase = createClient();
    let signInError: { message: string } | null;
    try {
      ({ error: signInError } = await withTimeout(
        supabase.auth.signInWithIdToken({ provider: "google", token: idToken }),
        12000,
      ));
    } catch (raceErr) {
      if (raceErr instanceof Error && raceErr.message === "timed-out") {
        // The request may well complete moments later in the background —
        // this is exactly the incident that showed a refresh can land
        // someone straight in their dashboard even after the button gave up
        // waiting. Surfaced as its own error kind, not a hard failure.
        throw new Error("signin-timed-out");
      }
      throw raceErr;
    }
    if (signInError) throw signInError;

    // Best-effort — signInWithIdToken() runs entirely client-side, so this
    // is the only place anything server-side learns the sign-in happened at
    // all. A logging hiccup (including a slow serverless cold start) is
    // isolated from the redirect below, and can't block it past 5s either.
    try {
      await withTimeout(logGoogleSignIn(), 5000);
    } catch (logErr) {
      console.error("Failed to record Google sign-in audit log:", logErr);
    }

    // Hard navigation (not router.push) so middleware and every server
    // component on the next page sees the freshly-set session cookie
    // immediately, with no stale-RSC-cache edge case to worry about.
    window.location.href = isSafeRedirectPath(next) ? next : "/dashboard";
  }

  function handleSignInError(err: unknown) {
    console.error("Google sign-in failed:", err);
    setErrorKind(err instanceof Error && err.message === "signin-timed-out" ? "timeout" : "failed");
    setPending(false);
  }

  // Picks up the result of signInWithRedirect() (below) after Google sends
  // the browser back here — a full page reload, so the click handler that
  // started it is long gone by the time this runs. Resolves to null on any
  // ordinary page load that isn't a return from a redirect, which is the
  // overwhelming majority of the time, so this is a no-op then.
  useEffect(() => {
    if (redirectCheckStarted.current) return;
    redirectCheckStarted.current = true;

    getRedirectResult(firebaseAuth)
      .then((result) => {
        if (!result) return;
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential?.idToken) {
          throw new Error("Google did not return an ID token");
        }
        setPending(true);
        return completeSignIn(credential.idToken);
      })
      .catch(handleSignInError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGoogleSignIn() {
    setErrorKind("none");
    setPending(true);
    try {
      const rxDesktop = (window as unknown as { rxDesktop?: { isDesktop?: boolean; signInWithGoogle?: () => Promise<void> } }).rxDesktop;
      if (rxDesktop?.isDesktop && rxDesktop.signInWithGoogle) {
        await rxDesktop.signInWithGoogle();
        setPending(false);
        return;
      }

      const result = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.idToken) {
        throw new Error("Google did not return an ID token");
      }
      await completeSignIn(credential.idToken);
    } catch (err) {
      const code = err instanceof Object && "code" in err ? (err as { code: string }).code : undefined;

      // The user closing the popup themselves isn't an error worth showing.
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setPending(false);
        return;
      }

      // Some mobile browsers (in-app webviews like Instagram/Facebook,
      // strict Safari popup-blocking configs) refuse to open the popup at
      // all rather than let the user complete it — fall back to a full-page
      // redirect instead of just failing. This call itself navigates away;
      // the useEffect above picks the result back up once Google returns.
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        try {
          await signInWithRedirect(firebaseAuth, googleAuthProvider);
        } catch (redirectErr) {
          handleSignInError(redirectErr);
        }
        return;
      }

      handleSignInError(err);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Button
        type="button"
        variant="outline"
        onClick={handleGoogleSignIn}
        disabled={pending}
        className="h-11 w-full gap-2 rounded-xl font-bold text-xs border-border/80 bg-background/60 hover:bg-background cursor-pointer" loading={pending}>
        {/* While signing in, the Button's own `loading` spinner is the only one: showing a second spinner here made two. */}
        {pending ? null : <GoogleIcon />}
        {t("continueWithGoogle")}
      </Button>

      {errorKind !== "none" ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive font-medium flex items-center gap-2">
          <span>{errorKind === "timeout" ? t("errorOAuthTimeout") : t("errorOAuthFailed")}</span>
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border/60" />
        <span className="text-[10px] font-bold tracking-wider text-muted-foreground">{t("orDivider")}</span>
        <div className="h-px flex-1 bg-border/60" />
      </div>
    </div>
  );
}
