"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

/**
 * The "I agree" tick box on signup and first-time setup. Never pre-ticked, because consent has to be a clear action by
 * the person. The form's submit button stays disabled until it is ticked, and the server checks it again.
 */
export function TermsConsent({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  const t = useTranslations("Auth");
  return (
    <label className="flex items-start gap-2.5 text-xs text-muted-foreground">
      <input
        type="checkbox"
        name="acceptTerms"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-primary"
        required
      />
      <span>
        {t("acceptTermsPrefix")}{" "}
        <Link href="/terms" target="_blank" className="font-medium text-foreground underline underline-offset-2">
          {t("termsLinkText")}
        </Link>{" "}
        {t("and")}{" "}
        <Link href="/privacy" target="_blank" className="font-medium text-foreground underline underline-offset-2">
          {t("privacyLinkText")}
        </Link>
        .
      </span>
    </label>
  );
}
