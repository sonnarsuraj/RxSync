import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SignupForm } from "./signup-form";

export default async function SignupPage() {
  const t = await getTranslations("Auth");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      <div className="flex justify-end self-end sm:self-auto sm:absolute sm:top-4 sm:right-4">
        <LanguageSwitcher />
      </div>
      <div className="flex w-full max-w-[400px] flex-col gap-5">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <div className="flex h-13 w-13 items-center justify-center rounded-full bg-primary font-heading text-xl font-bold text-primary-foreground">
            Rx
          </div>
          <p className="font-heading text-2xl font-bold">RxSync</p>
          <p className="max-w-[300px] text-sm text-muted-foreground">{t("signupSubtitle")}</p>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-[0_2px_8px_rgba(51,41,28,0.05)]">
          <SignupForm />
        </div>

        <p className="text-center text-sm text-muted-foreground">
          {t("alreadyHaveAccount")}{" "}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-2">
            {t("logInLink")}
          </Link>
        </p>

        <p className="text-center text-xs text-muted-foreground">
          <Link href="/faq" className="underline underline-offset-2 hover:text-foreground">
            {t("faqLinkText")}
          </Link>
        </p>
      </div>
    </div>
  );
}
