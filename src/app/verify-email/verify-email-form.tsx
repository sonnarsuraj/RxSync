"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertCircle, Check } from "lucide-react";
import { resendVerificationCode, verifyEmailCode, type VerifyState } from "@/lib/actions/verify-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: VerifyState = {};

const errorKeys: Record<string, string> = {
  emailRequired: "errorEmailMissing",
  codeFormat: "errorCodeFormat",
  invalidCode: "errorInvalidCode",
  tooManyAttempts: "errorTooManyAttempts",
  resendTooSoon: "errorResendTooSoon",
  sendFailed: "errorSendFailed",
};

export function VerifyEmailForm({
  email,
  initialCooldown,
  cooldownSeconds,
}: {
  email: string | null;
  initialCooldown: number;
  cooldownSeconds: number;
}) {
  const t = useTranslations("Auth");
  const [verifyState, verifyAction, verifying] = useActionState(verifyEmailCode, initialState);
  const [resendState, resendAction, resending] = useActionState(resendVerificationCode, initialState);

  const [typedEmail, setTypedEmail] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(initialCooldown);
  const effectiveEmail = email ?? typedEmail;

  // Restart the countdown when a new code has just been sent — synced during
  // render (React's documented pattern for adjusting state when a value
  // changes) rather than in an effect.
  const [prevResend, setPrevResend] = useState(resendState);
  if (resendState !== prevResend) {
    setPrevResend(resendState);
    if (resendState.notice) setCooldown(cooldownSeconds);
  }

  const counting = cooldown > 0;
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [counting]);

  const verifyError = verifyState.error ? t(errorKeys[verifyState.error] ?? "errorInvalidCode") : null;
  const resendError = resendState.error ? t(errorKeys[resendState.error] ?? "errorSendFailed") : null;

  return (
    <div className="flex flex-col gap-4">
      <form action={verifyAction} className="flex flex-col gap-4">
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
            aria-invalid={Boolean(verifyError)}
            className="h-12 text-center font-mono text-xl tracking-[0.35em]"
          />
        </div>

        {verifyError ? (
          <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {verifyError}
          </p>
        ) : null}

        <Button type="submit" className="h-11 w-full" loading={verifying}>
          {verifying ? t("verifyingButton") : t("verifyButton")}
        </Button>
      </form>

      <form action={resendAction} className="flex flex-col items-center gap-2">
        <input type="hidden" name="email" value={effectiveEmail} />
        <Button type="submit" variant="ghost" size="sm" disabled={counting || resending || !effectiveEmail}>
          {counting ? t("verifyResendIn", { seconds: cooldown }) : t("verifyResend")}
        </Button>
        {resendState.notice ? (
          <p className="flex items-center gap-1.5 text-xs text-success" role="status">
            <Check className="h-3.5 w-3.5" />
            {t("verifyCodeSent")}
          </p>
        ) : null}
        {resendError ? (
          <p className="text-xs text-destructive" role="alert">
            {resendError}
          </p>
        ) : null}
      </form>

      <div className="flex flex-col items-center gap-1 text-center text-xs text-muted-foreground">
        <p>{t("verifySpamHint")}</p>
        <Link href="/signup" className="font-semibold text-primary hover:underline underline-offset-2">
          {t("verifyWrongEmail")}
        </Link>
      </div>
    </div>
  );
}
