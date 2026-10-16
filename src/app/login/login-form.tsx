"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, Mail, Lock, ArrowRight, ShieldCheck } from "lucide-react";
import { signIn, type SignInState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

// Firebase (for Google sign-in) is ~110KB on its own — split into its own
// chunk so it loads in parallel instead of blocking the initial parse/exec
// of the email/password form, which is what most mobile visitors actually use.
const GoogleSignInSection = dynamic(
  () => import("@/components/google-signin-button").then((m) => m.GoogleSignInSection),
  { ssr: false, loading: () => <Skeleton className="h-11 w-full rounded-xl" /> },
);

const initialState: SignInState = {};

export function LoginForm({ next, defaultEmail }: { next?: string; defaultEmail?: string }) {
  const t = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const [showPassword, setShowPassword] = useState(false);
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <div className="flex flex-col gap-4">
      <GoogleSignInSection next={next} />

      <form action={formAction} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}

      {/* Email Field */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email" className="text-xs font-semibold text-foreground">
          {t("emailLabel")}
        </Label>
        <div className="relative">
          <Mail className="h-4 w-4 text-muted-foreground absolute left-3.5 top-3.5 pointer-events-none" />
          <Input
            key={`email-${state.fields?.email ?? defaultEmail ?? ""}`}
            id="email"
            name="email"
            defaultValue={state.fields?.email ?? defaultEmail ?? ""}
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            className="h-11 pl-10 text-xs font-medium border-border/80 bg-background/60 focus:bg-background focus:ring-2 focus:ring-primary/30 transition-all rounded-xl"
          />
        </div>
      </div>

      {/* Password Field */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password" className="text-xs font-semibold text-foreground">
            {t("passwordLabel")}
          </Label>
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-primary hover:underline underline-offset-2"
          >
            {t("forgotLink")}
          </Link>
        </div>
        <div className="relative">
          <Lock className="h-4 w-4 text-muted-foreground absolute left-3.5 top-3.5 pointer-events-none" />
          <Input
            key={`password-${state.fields?.password ?? ""}`}
            id="password"
            name="password"
            defaultValue={state.fields?.password ?? ""}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
            className="h-11 pl-10 pr-10 text-xs font-medium border-border/80 bg-background/60 focus:bg-background focus:ring-2 focus:ring-primary/30 transition-all rounded-xl"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3.5 top-3.5 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
            aria-label={showPassword ? t("hidePassword") : t("showPassword")}
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Error Output */}
      {state.error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive font-medium flex flex-col gap-1">
          <span>
            {state.error === "rateLimited"
              ? t("errorRateLimited")
              : t("invalidCredentials")}
          </span>
          {/* Generic tip, shown on every failed password attempt — not
              conditioned on whether this specific email actually is a
              Google-only account, so it can't be used to probe which
              accounts exist or how they authenticate. */}
          {state.error !== "rateLimited" ? (
            <span className="font-normal text-muted-foreground">{t("invalidCredentialsGoogleHint")}</span>
          ) : null}
        </div>
      ) : null}

      {/* Submit Button */}
      <Button
        type="submit"
        disabled={pending}
        className="mt-1 h-11 w-full gap-2 rounded-xl font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/20 cursor-pointer text-xs transition-all" loading={pending}>
        {pending ? (
          tCommon("loading")
        ) : (
          <>
            {t("signInButton")}
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>
      </form>
    </div>
  );
}
