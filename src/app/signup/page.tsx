import { getTranslations } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { AuthHeader } from "@/components/auth-header";
import { SignupView } from "./signup-view";

export default async function SignupPage() {
  const t = await getTranslations("Auth");

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      {/* Background Decorative Ambient Glows */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 left-10 h-72 w-72 rounded-full bg-teal-500/5 blur-3xl" />

      {/* Top bar: shared with log in / setup / verify e-mail so every signed-out page looks the same */}
      <AuthHeader wide trialBadge={t("signupTrialBadge")} backLabel={t("signupBackToHome")} supportNote="I am having trouble signing up." />

      {/* Main Responsive Layout: Motion Graphics (Desktop Left) + Shifted Form (Right) */}
      <main className="w-full flex-1 flex flex-col justify-center">
        <SignupView
          heading={t("signupHeading")}
          subheading={t("signupSubheading")}
          alreadyHaveAccount={t("alreadyHaveAccount")}
          logInLink={t("logInLink")}
        />
      </main>

      {/* Security Footer */}
      <footer className="w-full max-w-6xl flex items-center justify-between text-[11px] text-muted-foreground z-20 pt-2 border-t border-border/40">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{t("footerDataNote")}</span>
        </div>
      </footer>
    </div>
  );
}
