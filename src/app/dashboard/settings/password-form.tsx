"use client";

import { useActionState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updatePassword, type PasswordFormState } from "@/lib/actions/settings";

const initialState: PasswordFormState = {};

const errorKeys: Record<string, string> = {
  passwordTooShort: "errorPasswordTooShort",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
  saveFailed: "errorPasswordSaveFailed",
};

export function PasswordForm() {
  const t = useTranslations("Settings");
  const tCommon = useTranslations("Common");
  const [state, formAction, pending] = useActionState(updatePassword, initialState);

  const prevStateRef = useRef(state);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success) {
        toast.success(t("passwordSaved"));
        formRef.current?.reset();
      }
    }
  }, [state, t]);

  return (
    <Card>
      <form ref={formRef} action={formAction} className="contents">
        <CardHeader>
          <CardTitle>{t("passwordTitle")}</CardTitle>
          <CardDescription>{t("passwordDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="newPassword">{t("newPassword")}</Label>
              <Input id="newPassword" name="newPassword" defaultValue={state.fields?.newPassword ?? ""} type="password" required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
              <Input id="confirmPassword" name="confirmPassword" defaultValue={state.fields?.confirmPassword ?? ""} type="password" required />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("passwordMinLengthHint")}</p>
          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorPasswordSaveFailed")}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? tCommon("loading") : t("updatePassword")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
