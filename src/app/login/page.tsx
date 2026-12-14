import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileCheck2, Headphones, Lock, ShieldCheck } from "lucide-react";
import { AuthHeader } from "@/components/auth-header";
import { LoginForm } from "./login-form";
import { DesktopLoginNote } from "@/components/desktop-login-note";
import { PlatformCards } from "./platform-cards";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const { next, email } = await searchParams;
  const t = await getTranslations("Auth");

  const trustPoints = [
    {
      icon: ShieldCheck,
      title: t("featureRoleTitle"),
      description: t("featureRoleDescription"),
    },
    {
      icon: FileCheck2,
      title: t("trustComplianceTitle"),
      description: t("trustComplianceDescription"),
    },
    {
      icon: Headphones,
      title: t("trustSupportTitle"),
      description: t("trustSupportDescription"),
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col items-center justify-between bg-background px-3.5 py-4 text-foreground sm:px-6 sm:py-8">
      <AuthHeader backLabel={t("signupBackToHome")} supportNote="I am having trouble logging in." />

      <main className="my-auto flex w-full max-w-5xl flex-col gap-6 py-4 sm:py-6 lg:grid lg:grid-cols-[1.05fr_420px] lg:items-center lg:gap-12">
        {/* Sign-In Card FIRST on mobile so the form is above the fold; right column on desktop */}
        <section className="order-1 mx-auto flex w-full max-w-[420px] flex-col gap-4 sm:gap-5 lg:order-2 lg:mx-0">
          {/* Only inside the Windows app: "needs internet once" steps */}
          <DesktopLoginNote />
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:gap-5 sm:p-8">
            <div className="space-y-1 border-b border-border/70 pb-3.5 sm:pb-4">
              <h1 className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {t("loginTitle")}
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {t("loginSubtitleBoth")}
              </p>
            </div>

            <LoginForm next={next} defaultEmail={email} />

            <div className="flex items-center gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              <span>{t("footerDataNote")}</span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-xs text-muted-foreground">
              {t("noAccountYet")}{" "}
              <Link href="/signup" className="inline-flex min-h-9 items-center font-semibold text-primary hover:underline underline-offset-2">
                {t("startFreeTrial")}
              </Link>
            </p>
            <p className="text-xs text-muted-foreground">
              <Link href="/faq" className="inline-flex min-h-9 items-center underline underline-offset-2 transition-colors hover:text-foreground">
                {t("faqLinkText")}
              </Link>
            </p>
          </div>
        </section>

        {/* Trust & workspace context: full editorial column on desktop, compact scannable trust card below form on mobile */}
        <section className="order-2 mx-auto flex w-full max-w-[420px] flex-col gap-4 lg:order-1 lg:mx-0 lg:max-w-none lg:gap-6">
          {/* One account, two ways to work: website + Windows app (shown on phones too) */}
          <div className="space-y-2 lg:space-y-3">
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">
              {t("platformsEyebrow")}
            </p>
            <h2 className="font-heading text-xl font-bold leading-tight tracking-tight text-foreground lg:text-3xl">
              {t("platformsTitle")}
            </h2>
            <p className="max-w-lg text-xs leading-relaxed text-muted-foreground lg:text-sm">
              {t("platformsDescription")}
            </p>
          </div>

          <PlatformCards />

          <p className="pt-1 text-xs font-semibold text-foreground lg:pt-2">{t("trustTitle")}</p>
          <ul className="space-y-3 rounded-2xl border border-border/70 bg-muted/25 p-4 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
            {trustPoints.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary lg:h-9 lg:w-9">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground sm:text-sm">{title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground sm:text-xs">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex w-full max-w-5xl flex-col items-center gap-2 border-t border-border/50 pt-4 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link href="/terms" className="transition-colors hover:text-foreground">
            {t("termsLinkText")}
          </Link>
          <Link href="/privacy" className="transition-colors hover:text-foreground">
            {t("privacyLinkText")}
          </Link>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden />
            support.rxsync@gmail.com
          </span>
        </div>
      </footer>
    </div>
  );
}
