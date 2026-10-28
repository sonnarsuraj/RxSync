"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Eye, EyeOff, Store, User, Mail, Phone, Lock, Check, AlertCircle, ArrowRight } from "lucide-react";
import { signUp, type SignUpState } from "@/lib/actions/signup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PasswordStrengthIndicator } from "@/components/password-strength-indicator";
import { PHONE_REGEX } from "@/lib/validators";
import { cn } from "@/lib/utils";
import type { RegistrationActiveField } from "@/components/auth/registration-motion-art";

// Firebase (for Google sign-in) is ~110KB on its own — split into its own
// chunk so it loads in parallel instead of blocking the initial parse/exec
// of the signup form itself.
const GoogleSignInSection = dynamic(
  () => import("@/components/google-signin-button").then((m) => m.GoogleSignInSection),
  { ssr: false, loading: () => <Skeleton className="h-11 w-full rounded-xl" /> },
);

const initialState: SignUpState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  passwordTooShort: "errorPasswordTooShort",
  passwordWeak: "errorPasswordWeak",
  passwordsDoNotMatch: "errorPasswordsDoNotMatch",
  phoneRequired: "errorPhoneRequired",
  invalidPhone: "errorInvalidPhone",
  emailInUse: "errorEmailInUse",
  emailInUseAsStaff: "errorEmailInUseAsStaffDesc",
  emailInUseAsOwner: "errorEmailInUseAsOwnerDesc",
  signUpFailed: "errorSignUpFailed",
  rateLimited: "errorRateLimited",
  verificationEmailFailed: "errorVerificationEmailFailed",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SignupFormProps {
  onFieldFocus?: (field: RegistrationActiveField) => void;
  onFieldChange?: (
    field: "storeName" | "ownerFullName" | "phone" | "ownerEmail",
    value: string,
  ) => void;
}

export function SignupForm({ onFieldFocus, onFieldChange }: SignupFormProps = {}) {
  const t = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(signUp, initialState);

  const [storeName, setStoreName] = useState(state.fields?.storeName ?? "");
  const [ownerFullName, setOwnerFullName] = useState(state.fields?.ownerFullName ?? "");
  const [ownerEmail, setOwnerEmail] = useState(state.fields?.ownerEmail ?? "");
  const [phone, setPhone] = useState(state.fields?.phone ?? "");
  const [passwordVal, setPasswordVal] = useState("");
  const [confirmPasswordVal, setConfirmPasswordVal] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // Server round-trip returns the fields the user typed (minus passwords) so
  // a failed submission (e.g. duplicate email) doesn't force retyping. Synced
  // during render (React's documented pattern for "adjusting state when a
  // prop changes") rather than in an effect, to avoid an extra render pass.
  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state.fields) {
      setStoreName(state.fields.storeName ?? "");
      setOwnerFullName(state.fields.ownerFullName ?? "");
      setOwnerEmail(state.fields.ownerEmail ?? "");
      setPhone(state.fields.phone ?? "");
    }
  }

  const markTouched = (field: string) => setTouched((prev) => ({ ...prev, [field]: true }));

  const storeNameValid = storeName.trim().length > 0;
  const ownerFullNameValid = ownerFullName.trim().length > 0;
  const emailValid = EMAIL_RE.test(ownerEmail.trim());
  const phoneValid = PHONE_REGEX.test(phone);
  const phoneShowError = touched.phone && !phoneValid;
  const confirmTouched = touched.confirmPassword || confirmPasswordVal.length > 0;
  const passwordsMatch = confirmPasswordVal.length > 0 && confirmPasswordVal === passwordVal;

  return (
    <div className="flex flex-col gap-4">
      <GoogleSignInSection />

      <form action={formAction} className="flex flex-col gap-4">
      {/* Honeypot — hidden from real visitors via CSS, not just display:none
          (some bots skip fields with display:none), left in the tab order
          only for screen-reader-invisible off-screen positioning. */}
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label htmlFor="company_website">Company Website</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="storeName">
          {t("storeNameLabel")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Store className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="storeName"
            name="storeName"
            value={storeName}
            onChange={(e) => {
              setStoreName(e.target.value);
              onFieldChange?.("storeName", e.target.value);
            }}
            onFocus={() => onFieldFocus?.("storeName")}
            onBlur={() => {
              markTouched("storeName");
              onFieldFocus?.(null);
            }}
            placeholder={t("storeNamePlaceholder")}
            autoFocus
            required
            aria-invalid={touched.storeName && !storeNameValid}
            className="h-11 pl-9 pr-9"
          />
          {storeNameValid ? (
            <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" />
          ) : touched.storeName ? (
            <AlertCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-destructive" />
          ) : null}
        </div>
        {touched.storeName && !storeNameValid ? (
          <p className="text-xs text-destructive">{t("errorRequiredField")}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ownerFullName">
          {t("ownerFullNameLabel")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="ownerFullName"
            name="ownerFullName"
            value={ownerFullName}
            onChange={(e) => {
              setOwnerFullName(e.target.value);
              onFieldChange?.("ownerFullName", e.target.value);
            }}
            onFocus={() => onFieldFocus?.("ownerFullName")}
            onBlur={() => {
              markTouched("ownerFullName");
              onFieldFocus?.(null);
            }}
            required
            aria-invalid={touched.ownerFullName && !ownerFullNameValid}
            className="h-11 pl-9 pr-9"
          />
          {ownerFullNameValid ? (
            <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" />
          ) : touched.ownerFullName ? (
            <AlertCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-destructive" />
          ) : null}
        </div>
        {touched.ownerFullName && !ownerFullNameValid ? (
          <p className="text-xs text-destructive">{t("errorRequiredField")}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ownerEmail">
          {t("emailLabel")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="ownerEmail"
            name="ownerEmail"
            value={ownerEmail}
            onChange={(e) => {
              setOwnerEmail(e.target.value);
              onFieldChange?.("ownerEmail", e.target.value);
            }}
            onFocus={() => onFieldFocus?.("ownerEmail")}
            onBlur={() => {
              markTouched("ownerEmail");
              onFieldFocus?.(null);
            }}
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            aria-invalid={touched.ownerEmail && ownerEmail.length > 0 && !emailValid}
            className="h-11 pl-9 pr-9"
          />
          {ownerEmail.length > 0 && emailValid ? (
            <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" />
          ) : touched.ownerEmail && ownerEmail.length > 0 && !emailValid ? (
            <AlertCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-destructive" />
          ) : null}
        </div>
        {touched.ownerEmail && ownerEmail.length === 0 ? (
          <p className="text-xs text-destructive">{t("errorRequiredField")}</p>
        ) : touched.ownerEmail && ownerEmail.length > 0 && !emailValid ? (
          <p className="text-xs text-destructive">{t("invalidEmailHint")}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">
          {t("phoneLabelRequired")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "").slice(0, 10);
              setPhone(val);
              onFieldChange?.("phone", val);
            }}
            onFocus={() => onFieldFocus?.("phone")}
            onBlur={() => {
              markTouched("phone");
              onFieldFocus?.(null);
            }}
            required
            aria-invalid={phoneShowError}
            aria-describedby="phone-help"
            className="h-11 pl-9 pr-9"
          />
          {phoneValid ? (
            <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" />
          ) : phoneShowError ? (
            <AlertCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-destructive" />
          ) : null}
        </div>
        <p id="phone-help" className={cn("text-xs", phoneShowError ? "text-destructive" : "text-muted-foreground")}>
          {phoneShowError ? (phone.length === 0 ? t("errorPhoneRequired") : t("errorInvalidPhone")) : t("phoneWhy")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">
          {t("passwordLabel")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={passwordVal}
            onChange={(e) => setPasswordVal(e.target.value)}
            onFocus={() => onFieldFocus?.("password")}
            onBlur={() => {
              markTouched("password");
              onFieldFocus?.(null);
            }}
            required
            aria-invalid={touched.password && passwordVal.length === 0}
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
        {touched.password && passwordVal.length === 0 ? (
          <p className="text-xs text-destructive">{t("errorRequiredField")}</p>
        ) : null}
        <PasswordStrengthIndicator password={passwordVal} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmPassword">
          {t("confirmPasswordLabel")} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirmPasswordVal}
            onChange={(e) => setConfirmPasswordVal(e.target.value)}
            onFocus={() => onFieldFocus?.("confirmPassword")}
            onBlur={() => {
              markTouched("confirmPassword");
              onFieldFocus?.(null);
            }}
            required
            aria-invalid={confirmTouched && (confirmPasswordVal.length === 0 || !passwordsMatch)}
            className="h-11 pl-9 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            className="absolute right-3 top-3 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
            aria-label={showConfirmPassword ? t("hidePassword") : t("showPassword")}
          >
            {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        {confirmPasswordVal.length > 0 ? (
          <p className={cn("flex items-center gap-1 text-xs", passwordsMatch ? "text-success" : "text-destructive")}>
            {passwordsMatch ? <Check className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
            {passwordsMatch ? t("passwordsMatchHint") : t("errorPasswordsDoNotMatch")}
          </p>
        ) : touched.confirmPassword ? (
          <p className="text-xs text-destructive">{t("errorRequiredField")}</p>
        ) : null}
      </div>

      {state.error === "emailInUseAsStaff" ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs flex flex-col gap-2.5 text-foreground animate-in fade-in-50 duration-200" role="alert">
          <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
            <Store className="h-4 w-4 shrink-0" />
            <span>{t("errorEmailInUseAsStaffTitle")}</span>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            {t("errorEmailInUseAsStaffDesc")}
          </p>
          <div className="pt-1">
            <Button
              size="sm"
              render={<Link href={`/login?email=${encodeURIComponent(ownerEmail || state.fields?.ownerEmail || "")}`} />}
              className="h-9 w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span>{t("errorEmailInUseLoginLink")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : state.error === "emailInUseAsOwner" ? (
        <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 text-xs flex flex-col gap-2.5 text-foreground animate-in fade-in-50 duration-200" role="alert">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Store className="h-4 w-4 shrink-0" />
            <span>{t("errorEmailInUseAsOwnerTitle")}</span>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            {t("errorEmailInUseAsOwnerDesc")}
          </p>
          <div className="pt-1">
            <Button
              size="sm"
              render={<Link href={`/login?email=${encodeURIComponent(ownerEmail || state.fields?.ownerEmail || "")}`} />}
              className="h-9 w-full font-semibold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span>{t("errorEmailInUseOwnerLoginLink")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : state.error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs flex items-start gap-2.5 text-destructive animate-in fade-in-50 duration-200" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1 flex flex-col gap-1">
            <p className="font-semibold">{t(errorKeys[state.error] ?? "errorSignUpFailed")}</p>
            {state.error === "emailInUse" ? (
              <Link
                href={`/login?email=${encodeURIComponent(ownerEmail || state.fields?.ownerEmail || "")}`}
                className="underline underline-offset-2 font-medium hover:text-foreground inline-flex items-center gap-1 mt-0.5"
              >
                {t("errorEmailInUseLoginLink")} →
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <Button type="submit" className="mt-1 h-11 w-full" loading={pending}>
        {pending ? t("creatingAccount") : t("createAccountButton")}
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
    </div>
  );
}
