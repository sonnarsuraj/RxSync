"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Store, User, Phone, Check, AlertCircle } from "lucide-react";
import { completeOnboarding, type OnboardingState } from "@/lib/actions/onboarding";
import { TermsConsent } from "@/components/auth/terms-consent";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PHONE_REGEX } from "@/lib/validators";
import { cn } from "@/lib/utils";

const initialState: OnboardingState = {};

export interface OnboardingFormProps {
  suggestedName?: string;
  onFieldFocus?: (field: "storeName" | "ownerFullName" | "phone" | null) => void;
  onFieldChange?: (field: "storeName" | "ownerFullName" | "phone", value: string) => void;
}

export function OnboardingForm({
  suggestedName,
  onFieldFocus,
  onFieldChange,
}: OnboardingFormProps) {
  const t = useTranslations("Onboarding");
  const tAuth = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const [state, formAction, pending] = useActionState(completeOnboarding, initialState);
  const [accepted, setAccepted] = useState(false);

  const [storeName, setStoreName] = useState(state.fields?.storeName ?? "");
  // Google's name is only a starting point the user can edit or clear — the
  // field is still required, so a business/store email with no usable
  // Google display name just leaves this blank instead of silently guessing.
  const [ownerFullName, setOwnerFullName] = useState(state.fields?.ownerFullName ?? suggestedName ?? "");
  const [phone, setPhone] = useState(state.fields?.phone ?? "");
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state.fields) {
      if (state.fields.storeName !== undefined) {
        setStoreName(state.fields.storeName);
        onFieldChange?.("storeName", state.fields.storeName);
      }
      if (state.fields.ownerFullName !== undefined) {
        setOwnerFullName(state.fields.ownerFullName);
        onFieldChange?.("ownerFullName", state.fields.ownerFullName);
      }
      if (state.fields.phone !== undefined) {
        setPhone(state.fields.phone);
        onFieldChange?.("phone", state.fields.phone);
      }
    }
  }

  const markTouched = (field: string) => setTouched((prev) => ({ ...prev, [field]: true }));
  const storeNameValid = storeName.trim().length > 0;
  const ownerFullNameValid = ownerFullName.trim().length > 0;
  const phoneValid = PHONE_REGEX.test(phone);
  const phoneShowError = touched.phone && !phoneValid;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="storeName">
          {tAuth("storeNameLabel")} <span className="text-destructive">*</span>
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
            placeholder={tAuth("storeNamePlaceholder")}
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
          <p className="text-xs text-destructive">{tAuth("errorRequiredField")}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="ownerFullName">
          {tAuth("ownerFullNameLabel")} <span className="text-destructive">*</span>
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
          <p className="text-xs text-destructive">{tAuth("errorRequiredField")}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">
          {tAuth("phoneLabelRequired")} <span className="text-destructive">*</span>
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
          {phoneShowError ? (phone.length === 0 ? tAuth("errorPhoneRequired") : tAuth("errorInvalidPhone")) : tAuth("phoneWhy")}
        </p>
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error === "phoneRequired" ? tAuth("errorPhoneRequired") : state.error === "invalidPhone" ? tAuth("errorInvalidPhone") : state.error === "termsRequired" ? tAuth("errorTermsRequired") : t("errorOnboardingFailed")}
        </p>
      ) : null}

      <TermsConsent checked={accepted} onChange={setAccepted} />

      <Button type="submit" className="mt-1 h-11 w-full" disabled={pending || !accepted} loading={pending}>
        {pending ? tCommon("loading") : t("submitButton")}
      </Button>
    </form>
  );
}
