"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, ShieldAlert, QrCode, Loader2, Copy, KeyRound } from "lucide-react";
import {
  enrollMFA,
  verifyMFAEnrollment,
  unenrollMFA,
  generateRecoveryCodes,
  type MFAStatus,
} from "@/lib/actions/mfa";

export function MFASettingsSection({ initialStatus }: { initialStatus: MFAStatus }) {
  const t = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const [status, setStatus] = useState<MFAStatus>(initialStatus);
  const [isOpen, setIsOpen] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const handleStartEnrollment = () => {
    setError(null);
    startTransition(async () => {
      const res = await enrollMFA();
      if (res.error || !res.qrCode || !res.factorId) {
        setError(res.error || "enrollFailed");
        return;
      }
      setQrCode(res.qrCode);
      setSecret(res.secret || null);
      setFactorId(res.factorId);
      setIsOpen(true);
    });
  };

  const handleVerifyAndEnable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId || !code.trim()) return;

    setError(null);
    startTransition(async () => {
      const res = await verifyMFAEnrollment(factorId, code);
      if (res.error) {
        setError(t("invalidMfaCode"));
        return;
      }
      setStatus({ isEnabled: true, factorId });
      setIsOpen(false);
      setQrCode(null);
      setFactorId(null);
      setCode("");
      if (res.recoveryCodes?.length) setRecoveryCodes(res.recoveryCodes);
    });
  };

  const handleRegenerateRecoveryCodes = () => {
    setError(null);
    startTransition(async () => {
      const res = await generateRecoveryCodes();
      if (res.error || !res.codes) {
        setError(t("recoveryCodesGenerationFailed"));
        return;
      }
      setRecoveryCodes(res.codes);
    });
  };

  const handleCopyRecoveryCodes = () => {
    if (!recoveryCodes) return;
    navigator.clipboard.writeText(recoveryCodes.join("\n")).then(
      () => toast.success(t("recoveryCodesCopied")),
      () => toast.error(t("recoveryCodesCopyFailed")),
    );
  };

  const handleDisable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!status.factorId || !disableCode.trim()) return;
    setError(null);
    startTransition(async () => {
      const res = await unenrollMFA(status.factorId!, disableCode);
      if (res.error) {
        setError(res.error === "invalidMfaCode" ? t("invalidMfaCode") : res.error);
        return;
      }
      setStatus({ isEnabled: false });
      setConfirmDisableOpen(false);
      setDisableCode("");
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-xs flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              status.isEnabled
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {status.isEnabled ? <ShieldCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
          </div>
          <div>
            <h3 className="font-semibold text-foreground">{t("mfaSetupTitle")}</h3>
            <p className="text-sm text-muted-foreground">{t("mfaSetupDescription")}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status.isEnabled ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRegenerateRecoveryCodes}
                disabled={isPending}
              >
                {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                {t("regenerateRecoveryCodesButton")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError(null);
                  setDisableCode("");
                  setConfirmDisableOpen(true);
                }}
                disabled={isPending}
                className="text-destructive hover:bg-destructive/10"
              >
                {t("disableMfaButton")}
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={handleStartEnrollment} disabled={isPending}>
              {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <QrCode className="mr-2 h-4 w-4" />}
              {t("enableMfaButton")}
            </Button>
          )}
        </div>
      </div>

      <div className="text-xs font-medium text-muted-foreground flex items-center gap-2">
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            status.isEnabled ? "bg-emerald-500" : "bg-muted-foreground/40"
          }`}
        />
        {status.isEnabled ? t("mfaEnabled") : t("mfaDisabled")}
      </div>

      {isOpen && qrCode ? (
        <div className="mt-4 rounded-lg border border-border bg-muted/30 p-5 flex flex-col items-center text-center gap-4">
          <div className="bg-white p-3 rounded-lg shadow-xs border border-border">
            <img src={qrCode} alt="TOTP QR Code" className="h-44 w-44" />
          </div>

          <div className="max-w-xs space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Scan with Google Authenticator, Authy, or 1Password</p>
            {secret ? (
              <p className="text-[11px] font-mono bg-muted p-1 rounded text-foreground select-all break-all">
                Key: {secret}
              </p>
            ) : null}
          </div>

          <form onSubmit={handleVerifyAndEnable} className="w-full max-w-xs space-y-3">
            <div className="space-y-1 text-left">
              <Label htmlFor="mfa-code" className="text-xs font-medium">
                {t("mfaCodeLabel")}
              </Label>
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
                className="h-10 text-center font-mono text-lg tracking-widest"
              />
            </div>

            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-1/2"
                onClick={() => setIsOpen(false)}
              >
                {tCommon("cancel")}
              </Button>
              <Button type="submit" size="sm" className="w-1/2" disabled={isPending || code.length < 6}>
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("verifyMfaButton")}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {confirmDisableOpen ? (
        <form
          onSubmit={handleDisable}
          className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-5 flex flex-col items-center text-center gap-3 max-w-xs mx-auto w-full"
        >
          <p className="text-xs text-muted-foreground">{t("confirmDisableMfaPrompt")}</p>
          <div className="space-y-1 text-left w-full">
            <Label htmlFor="mfa-disable-code" className="text-xs font-medium">
              {t("mfaCodeLabel")}
            </Label>
            <Input
              id="mfa-disable-code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="123456"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              required
              autoFocus
              className="h-10 text-center font-mono text-lg tracking-widest"
            />
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}

          <div className="flex gap-2 w-full">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-1/2"
              onClick={() => {
                setConfirmDisableOpen(false);
                setDisableCode("");
                setError(null);
              }}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="sm"
              className="w-1/2"
              disabled={isPending || disableCode.length < 6}
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("disableMfaButton")}
            </Button>
          </div>
        </form>
      ) : null}

      {recoveryCodes ? (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-5 flex flex-col items-center text-center gap-3">
          <KeyRound className="h-6 w-6 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-foreground">{t("recoveryCodesTitle")}</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">{t("recoveryCodesWarning")}</p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-xs bg-background border border-border rounded-lg p-3 w-full max-w-xs select-all">
            {recoveryCodes.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <div className="flex gap-2 w-full max-w-xs">
            <Button type="button" variant="outline" size="sm" className="w-1/2" onClick={handleCopyRecoveryCodes}>
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              {tCommon("copy")}
            </Button>
            <Button type="button" size="sm" className="w-1/2" onClick={() => setRecoveryCodes(null)}>
              {t("recoveryCodesSavedButton")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
