import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const t = await getTranslations("Auth");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      <div className="flex justify-end self-end sm:self-auto sm:absolute sm:top-4 sm:right-4">
        <LanguageSwitcher />
      </div>
      <div className="flex w-full max-w-[400px] flex-col gap-5">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#14532d] font-heading text-lg font-black text-white relative shadow-xs">
            Rx<span className="h-2 w-2 rounded-full bg-[#84cc16] absolute top-1.5 right-1.5"></span>
          </div>
          <p className="font-heading text-3xl font-black tracking-tight text-[#14532d]">
            Rx<span className="text-[#84cc16]">Sync</span>
          </p>
          <p className="max-w-[280px] text-xs font-bold uppercase tracking-widest text-slate-500">SMART STORE ANALYTICS</p>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-[0_2px_8px_rgba(51,41,28,0.05)]">
          <LoginForm next={next} />
        </div>

        <p className="text-center text-sm text-muted-foreground">
          {t("noAccountYet")}{" "}
          <Link href="/signup" className="font-medium text-foreground underline underline-offset-2">
            {t("signUpLink")}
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
