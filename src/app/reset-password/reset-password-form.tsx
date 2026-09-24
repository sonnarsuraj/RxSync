"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";
import { resetPassword, type PasswordResetState } from "@/lib/actions/password-reset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordStrengthIndicator } from "@/components/password-strength-indicator";

const initialState: PasswordResetState = {};

const errorKeys: Record<string, string> = {
  emailRequired: "errorEmailMissing",
  codeFormat: "errorCodeFormat",
  invalidCode: "errorInvalidCode",
  tooManyAttempts: "errorTooManyAttempts",
  passwordTooShort: "errorPasswordTooShort",
  passwordWeak: "errorPasswordWeak",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
  samePassword: "errorSamePassword",
  resetFailed: "errorResetFailed",
  invalidInput: "errorInvalidInput",
};

export function ResetPasswordForm({ email }: { email: string | null }) {
  const t = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(resetPassword, initialState);

  const [typedEmail, setTypedEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const error = state.error ? t(errorKeys[state.error] ?? "errorResetFailed") : null;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t("emailLabel")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={typedEmail}
            onChange={(e) => setTypedEmail(e.target.value)}
            placeholder="name@example.com"
            required
            className="h-11"
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="code">{t("verifyCodeLabel")}</Label>
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
          autoFocus={Boolean(email)}
          required
          className="h-12 text-center font-mono text-xl tracking-[0.35em]"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t("newPasswordLabel")}</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="h-11 pl-9 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-3 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
            aria-label={showPassword ? t("hidePassword") : t("showPassword")}
          >
            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        <PasswordStrengthIndicator password={password} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmPassword">{t("confirmPasswordLabel")}</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            className="h-11 pl-9"
          />
        </div>
        {confirmPassword.length > 0 && confirmPassword !== password ? (
          <p className="text-xs text-destructive">{t("errorPasswordsDoNotMatch")}</p>
        ) : null}
      </div>

      {error ? (
        <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-11 w-full" loading={pending}>
        {pending ? t("resettingButton") : t("resetButton")}
      </Button>
    </form>
  );
}
