"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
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
import { PasswordStrengthIndicator } from "@/components/password-strength-indicator";
import { updatePassword, type PasswordFormState } from "@/lib/actions/settings";

const initialState: PasswordFormState = {};

const errorKeys: Record<string, string> = {
  passwordTooShort: "errorPasswordTooShort",
  passwordWeak: "errorPasswordWeak",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
  saveFailed: "errorPasswordSaveFailed",
};

export function PasswordForm() {
  const t = useTranslations("Settings");
  const tCommon = useTranslations("Common");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [newPasswordVal, setNewPasswordVal] = useState("");
  const [state, formAction, pending] = useActionState(updatePassword, initialState);

  const prevStateRef = useRef(state);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success) {
        toast.success(t("passwordSaved"));
        formRef.current?.reset();
        // newPassword is now a controlled input (for the live strength
        // indicator) — the native reset() above resets the DOM value, but
        // React would just re-render it back to whatever this state still
        // holds, so it has to be cleared here too. Deferred past a
        // microtask boundary, not called synchronously in the effect body —
        // same `react-hooks/set-state-in-effect` fix already established
        // elsewhere in this codebase for this exact pattern.
        queueMicrotask(() => setNewPasswordVal(""));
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="newPassword">{t("newPassword")}</Label>
              <div className="relative">
                <Input
                  id="newPassword"
                  name="newPassword"
                  value={newPasswordVal}
                  onChange={(e) => setNewPasswordVal(e.target.value)}
                  type={showNewPassword ? "text" : "password"}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                  aria-label={showNewPassword ? "Hide password" : "Show password"}
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  defaultValue={""}
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
          <PasswordStrengthIndicator password={newPasswordVal} />
          <p className="text-xs text-muted-foreground">{t("passwordMinLengthHint")}</p>
          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorPasswordSaveFailed")}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending} loading={pending}>
            {pending ? tCommon("loading") : t("updatePassword")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
