"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { TermsConsent } from "@/components/auth/terms-consent";
import { acceptTerms, type AcceptTermsState } from "@/lib/actions/consent";

export function AcceptTermsForm() {
  const t = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(acceptTerms, {} as AcceptTermsState);
  const [accepted, setAccepted] = useState(false);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <TermsConsent checked={accepted} onChange={setAccepted} />
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error === "termsRequired" ? t("errorTermsRequired") : t("acceptScreenFailed")}
        </p>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={!accepted || pending} loading={pending}>
        {t("acceptScreenButton")}
      </Button>
    </form>
  );
}
