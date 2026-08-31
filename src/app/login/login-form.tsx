"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff } from "lucide-react";
import { signIn, type SignInState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: SignInState = {};

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const [showPassword, setShowPassword] = useState(false);
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t("emailLabel")}</Label>
        <Input
          key={`email-${state.fields?.email ?? ""}`}
          id="email"
          name="email"
          defaultValue={state.fields?.email ?? ""}
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          required
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t("passwordLabel")}</Label>
        <div className="relative">
          <Input
            key={`password-${state.fields?.password ?? ""}`}
            id="password"
            name="password"
            defaultValue={state.fields?.password ?? ""}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
            className="h-11 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-3 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error === "rateLimited"
            ? t("errorRateLimited")
            : t("invalidCredentials")}
        </p>
      ) : null}
      <Button type="submit" className="mt-2 h-11 w-full" disabled={pending}>
        {pending ? tCommon("loading") : t("signInButton")}
      </Button>
    </form>
  );
}
