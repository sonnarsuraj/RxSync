import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ShieldCheck, Store } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import { signOut } from "@/lib/actions/auth";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  // proxy.ts already guarantees a session reaches this route — this only
  // guards against someone who finished onboarding revisiting the page.
  const profile = await getCurrentProfile();
  if (profile) {
    redirect("/");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const t = await getTranslations("Onboarding");
  const tAuth = await getTranslations("Auth");
  // Google's display name is only a convenience prefill for the form field
  // below (Suraj's call: some owners use a store/business email that
  // doesn't carry their real name, so the form always asks explicitly
  // rather than trusting this silently) — never falls back to the email
  // here, unlike the greeting, since showing "Welcome, someone@gmail.com"
  // as a *name* in an editable field would be actively wrong, not just imprecise.
  const suggestedName: string | undefined = user.user_metadata?.full_name || user.user_metadata?.name || undefined;
  const displayName = suggestedName || user.email;

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />

      <header className="w-full max-w-5xl flex items-center justify-between z-20 pb-4 border-b border-border/40">
        <BrandLogo size="md" priority />
        <div className="flex items-center gap-2">
          <SupportWhatsAppLink variant="text" note="I am setting up my store." className="max-sm:hidden" />
          <SupportWhatsAppLink variant="icon" note="I am setting up my store." className="sm:hidden" />
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="my-auto w-full max-w-[420px] flex flex-col gap-6 z-20 pt-4 pb-6">
        <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
          <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-bold text-primary uppercase tracking-wider">
              <Store className="h-3.5 w-3.5" />
              {t("welcomeGreeting", { name: displayName ?? "" })}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">{t("title")}</h1>
            <p className="text-xs text-muted-foreground max-w-[300px]">{t("subtitle")}</p>
          </div>

          <OnboardingForm suggestedName={suggestedName} />

          <div className="pt-2 border-t border-border/60 text-center flex flex-col items-center gap-1">
            <p className="text-[11px] text-muted-foreground truncate max-w-full">
              {t("signedInAs", { email: user.email ?? "" })}
            </p>
            <form action={signOut}>
              <button
                type="submit"
                className="text-xs font-semibold text-primary hover:underline underline-offset-2 transition-colors cursor-pointer"
              >
                {t("signOutAndSwitchAccount")}
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-5xl flex items-center justify-between text-[11px] text-muted-foreground z-20 pt-2 border-t border-border/40">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{tAuth("footerDataNote")}</span>
        </div>
      </footer>
    </div>
  );
}
