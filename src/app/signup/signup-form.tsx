"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { signUp, type SignUpState } from "@/lib/actions/signup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordStrengthIndicator } from "@/components/password-strength-indicator";

const initialState: SignUpState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  passwordTooShort: "errorPasswordTooShort",
  passwordWeak: "errorPasswordWeak",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
  emailInUse: "errorEmailInUse",
  signUpFailed: "errorSignUpFailed",
};

export function SignupForm() {
  const t = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const [passwordVal, setPasswordVal] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [state, formAction, pending] = useActionState(signUp, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {/* Honeypot — hidden from real visitors via CSS, not just display:none
          (some bots skip fields with display:none), left in the tab order
          only for screen-reader-invisible off-screen positioning. */}
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label htmlFor="company_website">Company Website</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="storeName">{t("storeNameLabel")}</Label>
        <Input
          key={`storeName-${state.fields?.storeName ?? ""}`}
          id="storeName"
          name="storeName"
          defaultValue={state.fields?.storeName ?? ""}
          placeholder={t("storeNamePlaceholder")}
          required
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ownerFullName">{t("ownerFullNameLabel")}</Label>
        <Input
          key={`ownerFullName-${state.fields?.ownerFullName ?? ""}`}
          id="ownerFullName"
          name="ownerFullName"
          defaultValue={state.fields?.ownerFullName ?? ""}
          required
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ownerEmail">{t("emailLabel")}</Label>
        <Input
          key={`ownerEmail-${state.fields?.ownerEmail ?? ""}`}
          id="ownerEmail"
          name="ownerEmail"
          defaultValue={state.fields?.ownerEmail ?? ""}
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          required
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">{t("phoneLabelOptional")}</Label>
        <Input
          key={`phone-${state.fields?.phone ?? ""}`}
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          inputMode="numeric"
          maxLength={10}
          defaultValue={state.fields?.phone ?? ""}
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t("passwordLabel")}</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={passwordVal}
            onChange={(e) => setPasswordVal(e.target.value)}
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
        <PasswordStrengthIndicator password={passwordVal} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmPassword">{t("confirmPasswordLabel")}</Label>
        <div className="relative">
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            required
            className="h-11 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            className="absolute right-3 top-3 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
          >
            {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {t(errorKeys[state.error] ?? "errorSignUpFailed")}
        </p>
      ) : null}

      <Button type="submit" className="mt-1 h-11 w-full" disabled={pending}>
        {pending ? tCommon("loading") : t("createAccountButton")}
      </Button>

      <p className="text-center text-[11px] text-muted-foreground">
        {t("agreeToTermsPrefix")}{" "}
        <Link href="/terms" target="_blank" className="underline underline-offset-2 hover:text-foreground">
          {t("termsLinkText")}
        </Link>{" "}
        {t("and")}{" "}
        <Link href="/privacy" target="_blank" className="underline underline-offset-2 hover:text-foreground">
          {t("privacyLinkText")}
        </Link>
        .
      </p>
    </form>
  );
}
