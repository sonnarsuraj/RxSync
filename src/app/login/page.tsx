import { getTranslations } from "next-intl/server";
import { Pill, ShieldCheck, Sparkles } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const t = await getTranslations("Auth");

  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-8">
      <div className="grid w-full max-w-6xl gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="hero-panel hidden min-h-[640px] flex-col justify-between px-8 py-8 lg:flex">
          <div className="relative z-10 max-w-xl">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-[0_24px_44px_-24px_color-mix(in_oklch,var(--primary)_80%,transparent)]">
              <Pill className="h-6 w-6" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-primary/85">
              {t("heroEyebrow")}
            </p>
            <h1 className="mt-4 font-heading text-5xl font-semibold tracking-[-0.06em] text-foreground">
              {t("heroTitle")}
            </h1>
            <p className="mt-5 text-base leading-7 text-muted-foreground">
              {t("heroDescription")}
            </p>
          </div>

          <div className="relative z-10 grid gap-3 sm:grid-cols-2">
            <div className="rounded-3xl border border-white/70 bg-white/76 p-5">
              <Sparkles className="h-5 w-5 text-primary" />
              <p className="mt-3 font-heading text-lg font-semibold tracking-[-0.04em]">
                {t("featureCounterTitle")}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {t("featureCounterDescription")}
              </p>
            </div>
            <div className="rounded-3xl border border-white/70 bg-white/76 p-5">
              <ShieldCheck className="h-5 w-5 text-success" />
              <p className="mt-3 font-heading text-lg font-semibold tracking-[-0.04em]">
                {t("featureRoleTitle")}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {t("featureRoleDescription")}
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-col justify-center gap-4">
          <div className="flex justify-end">
            <LanguageSwitcher />
          </div>
          <Card className="shell-panel-strong border-0">
            <CardHeader className="gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Pill className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="font-heading text-3xl font-semibold tracking-[-0.05em]">
                  {t("loginTitle")}
                </CardTitle>
                <CardDescription className="mt-2 max-w-sm text-sm leading-6">
                  {t("loginSubtitle")}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <LoginForm next={next} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
