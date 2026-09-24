"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Mail } from "lucide-react";
import { requestPasswordReset, type PasswordResetState } from "@/lib/actions/password-reset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: PasswordResetState = {};

const errorKeys: Record<string, string> = {
  invalidEmail: "invalidEmailHint",
  tooManyAttempts: "errorTooManyAttempts",
  sendFailed: "errorSendFailed",
};

export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState);
  const error = state.error ? t(errorKeys[state.error] ?? "errorSendFailed") : null;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t("emailLabel")}</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            autoFocus
            required
            aria-invalid={Boolean(error)}
            className="h-11 pl-9"
          />
        </div>
      </div>

      {error ? (
        <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-11 w-full" loading={pending}>
        {pending ? t("forgotSendingButton") : t("forgotButton")}
      </Button>
    </form>
  );
}
