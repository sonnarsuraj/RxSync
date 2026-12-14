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

  // Short badges; the full sentence is the hover/long-press title.
  const trustPoints = [
    { icon: ShieldCheck, title: t("featureRoleTitle"), description: t("featureRoleDescription") },
    { icon: FileCheck2, title: t("trustComplianceTitle"), description: t("trustComplianceDescription") },
    { icon: Headphones, title: t("trustSupportTitle"), description: t("trustSupportDescription") },
  ];

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between overflow-hidden bg-background px-3.5 py-4 text-foreground sm:px-6 sm:py-8">
      {/* Soft brand backdrop: dot grid + two blurred green glows */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-0">
        <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="absolute -left-40 top-24 size-[520px] rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -right-32 bottom-0 size-[420px] rounded-full bg-lime-400/10 blur-3xl" />
      </div>

      <div className="relative z-10 flex w-full flex-col items-center">
        <AuthHeader wide backLabel={t("signupBackToHome")} supportNote="I am having trouble logging in." />
      </div>

      <main className="relative z-10 my-auto flex w-full max-w-6xl flex-col gap-8 py-6 sm:py-10 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-14">
        {/* Sign-in card FIRST on phones so the form is above the fold; right column on desktop */}
        <section className="order-1 mx-auto flex w-full max-w-[420px] flex-col gap-4 lg:order-2 lg:mx-0">
          {/* Only inside the Windows app: "needs internet once" steps */}
          <DesktopLoginNote />
          <div className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-[0_20px_60px_-24px_rgba(20,83,45,0.35)]">
            <div aria-hidden className="h-1.5 w-full bg-gradient-to-r from-[#14532d] via-primary to-lime-400" />
            <div className="flex flex-col gap-5 p-5 sm:p-8">
              <div className="space-y-1.5">
                <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">{t("loginTitle")}</h1>
                <p className="text-sm text-muted-foreground">{t("loginSubtitleBoth")}</p>
              </div>

              <LoginForm next={next} defaultEmail={email} />

              <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                <span>{t("footerDataNote")}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <p className="text-sm text-muted-foreground">
              {t("noAccountYet")}{" "}
              <Link href="/signup" className="inline-flex min-h-9 items-center font-semibold text-primary underline-offset-2 hover:underline">
                {t("startFreeTrial")}
              </Link>
            </p>
            <Link href="/faq" className="inline-flex min-h-9 items-center text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground">
              {t("faqLinkText")}
            </Link>
          </div>
        </section>

        {/* One account, two ways to work: website + Windows app (shown on phones too, below the form) */}
        <section className="order-2 mx-auto flex w-full max-w-[420px] flex-col gap-6 sm:max-w-2xl lg:order-1 lg:mx-0 lg:max-w-none">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-primary uppercase">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              {t("platformsEyebrow")}
            </span>
            <h2 className="max-w-xl font-heading text-2xl font-bold leading-[1.15] tracking-tight text-foreground sm:text-3xl lg:text-[2.6rem]">
              {t("platformsTitle")}
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground lg:text-[15px]">
              {t("platformsDescription")}
            </p>
          </div>

          <PlatformCards />

          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("trustTitle")}</p>
            <ul className="flex flex-wrap gap-2">
              {trustPoints.map(({ icon: Icon, title, description }) => (
                <li
                  key={title}
                  title={description}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 py-1.5 pl-1.5 pr-3.5 text-xs font-medium text-foreground shadow-sm backdrop-blur"
                >
                  <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  {title}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="relative z-10 flex w-full max-w-6xl flex-col items-center gap-2 border-t border-border/50 pt-4 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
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
