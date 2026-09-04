"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, KeyRound, Loader2 } from "lucide-react";
import { verifyMFALogin, verifyRecoveryCode } from "@/lib/actions/mfa";
import { signOut } from "@/lib/actions/auth";
import { isSafeRedirectPath } from "@/lib/utils";

export function MFAChallengeForm({ factorId, next }: { factorId: string; next?: string }) {
  const t = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const [mode, setMode] = useState<"totp" | "recovery">("totp");
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recoveryUsed, setRecoveryUsed] = useState(false);
  const [isPending, startTransition] = useTransition();

  const goToDashboard = () => router.push(isSafeRedirectPath(next) ? next : "/dashboard");

  const handleSubmitTotp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;

    setError(null);
    startTransition(async () => {
      const res = await verifyMFALogin(factorId, code);
      if (res.error) {
        setError(t("invalidMfaCode"));
        return;
      }
      goToDashboard();
    });
  };

  const handleSubmitRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryCode.trim()) return;

    setError(null);
    startTransition(async () => {
      const res = await verifyRecoveryCode(recoveryCode);
      if (res.error) {
        setError(t("invalidRecoveryCode"));
        return;
      }
      // Using a recovery code disables MFA on this account (see verifyRecoveryCode's
      // own comment) — show that plainly for a beat before continuing, rather than
      // silently landing on the dashboard as if nothing happened.
      setRecoveryUsed(true);
    });
  };

  if (recoveryUsed) {
    return (
      <div className="flex flex-col gap-5 text-center">
        <KeyRound className="h-8 w-8 text-primary mx-auto" />
        <p className="text-sm text-foreground">{t("recoveryCodeUsedNotice")}</p>
        <Button className="h-11 w-full" onClick={goToDashboard}>
          {t("continueToDashboardButton")}
        </Button>
      </div>
    );
  }

  if (mode === "recovery") {
    return (
      <form onSubmit={handleSubmitRecovery} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="recovery-code">{t("recoveryCodeLabel")}</Label>
          <div className="relative">
            <Input
              id="recovery-code"
              type="text"
              placeholder="XXXXX-XXXXX"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              required
              autoFocus
              className="h-12 text-center font-mono text-lg tracking-widest pl-10"
            />
            <KeyRound className="absolute left-3 top-3.5 h-5 w-5 text-muted-foreground" />
          </div>
        </div>

        {error ? (
          <p className="text-sm text-destructive text-center" role="alert">
            {error}
          </p>
        ) : null}

        <Button type="submit" className="h-11 w-full" disabled={isPending || !recoveryCode.trim()}>
          {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : t("verifyMfaButton")}
        </Button>

        <button
          type="button"
          onClick={() => {
            setMode("totp");
            setError(null);
          }}
          className="text-xs text-muted-foreground hover:text-foreground underline text-center transition-colors"
        >
          {t("backToAuthenticatorLink")}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmitTotp} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="mfa-code">{t("mfaCodeLabel")}</Label>
        <div className="relative">
          <Input
            id="mfa-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            autoFocus
            className="h-12 text-center font-mono text-xl tracking-[0.4em] pl-10"
          />
          <ShieldCheck className="absolute left-3 top-3.5 h-5 w-5 text-muted-foreground" />
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive text-center" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-11 w-full" disabled={isPending || code.length < 6}>
        {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : t("verifyMfaButton")}
      </Button>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setMode("recovery");
            setError(null);
          }}
          className="text-xs text-muted-foreground hover:text-foreground underline text-center transition-colors"
        >
          {t("useRecoveryCodeLink")}
        </button>
        <button
          type="button"
          onClick={() => startTransition(() => signOut())}
          className="text-xs text-muted-foreground hover:text-foreground underline text-center transition-colors"
        >
          {tCommon("signOut")}
        </button>
      </div>
    </form>
  );
}
