"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updateStoreOwnerPassword,
  type ResetPasswordState,
} from "@/lib/actions/admin-stores";
import { KeyRound } from "lucide-react";

const initialState: ResetPasswordState = {};

const errorKeys: Record<string, string> = {
  notAuthenticated: "errorNotAuthenticated",
  notAuthorized: "errorNotAuthorized",
  invalidInput: "errorInvalidInput",
  ownerNotFound: "errorOwnerNotFound",
  passwordResetFailed: "errorPasswordResetFailed",
  passwordTooShort: "errorPasswordTooShort",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
};

export function ResetPasswordDialog({
  storeId,
  storeName,
  open,
  onOpenChange,
}: {
  storeId: number | string;
  storeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Admin");
  const [state, formAction, pending] = useActionState(updateStoreOwnerPassword, initialState);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  function generateTemporaryPassword() {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  }

  function handleClose() {
    onOpenChange(false);
    setPassword("");
    setConfirmPassword("");
  }

  function handleGeneratePassword() {
    const nextPassword = generateTemporaryPassword();
    setPassword(nextPassword);
    setConfirmPassword(nextPassword);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {state.success ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                {t("passwordResetSuccessTitle")}
              </DialogTitle>
              <DialogDescription>
                {t("passwordResetSuccessDescription", { storeName })}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-3 gap-2 rounded-md border bg-muted/50 p-4 text-sm">
              <dt className="text-muted-foreground">{t("ownerEmail")}</dt>
              <dd className="col-span-2 font-medium">{state.success.ownerEmail}</dd>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("passwordUpdatedNote")}
            </p>
            <DialogFooter className="mt-4">
              <Button onClick={handleClose}>{t("done")}</Button>
            </DialogFooter>
          </>
        ) : (
          <form key={open ? `open-${storeId}` : "closed"} action={formAction} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                {t("setPasswordTitle")}
              </DialogTitle>
              <DialogDescription>
                {t("setPasswordDescription", { storeName })}
              </DialogDescription>
            </DialogHeader>

            <input type="hidden" name="storeId" defaultValue={state.fields?.storeId ?? ""} value={storeId} />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="password">{t("newPassword")}</Label>
                <Button type="button" variant="outline" size="sm" onClick={handleGeneratePassword}>
                  {t("generatePassword")}
                </Button>
              </div>
              <Input
                id="password"
                name="password" defaultValue={state.fields?.password ?? ""}
                type="password"
                autoComplete="new-password"
                maxLength={72}
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("passwordMinLengthHint")}</p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
              <Input
                id="confirmPassword"
                name="confirmPassword" defaultValue={state.fields?.confirmPassword ?? ""}
                type="password"
                autoComplete="new-password"
                maxLength={72}
                minLength={6}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>

            <div className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
              {t("setPasswordHelp")}
            </div>

            {state.error ? (
              <p className="text-sm text-destructive font-medium" role="alert">
                {t(errorKeys[state.error] ?? "errorPasswordResetFailed")}
              </p>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? t("saving") : t("setOwnerPassword")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
