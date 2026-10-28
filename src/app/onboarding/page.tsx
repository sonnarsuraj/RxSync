import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { AuthHeader } from "@/components/auth-header";
import { OnboardingView } from "./onboarding-view";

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
  // below (some owners use a store/business email that doesn't carry their real
  // name, so the form always asks explicitly rather than trusting this silently) —
  // never falls back to the email here, unlike the greeting.
  const suggestedName: string | undefined =
    user.user_metadata?.full_name || user.user_metadata?.name || undefined;
  const displayName = suggestedName || user.email;

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      {/* Background ambient lighting glows */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 left-10 h-72 w-72 rounded-full bg-teal-500/5 blur-3xl" />

      {/* Top bar: shared with log in / sign up / verify e-mail so every signed-out page looks the same */}
      <AuthHeader wide supportNote="I am setting up my store." />

      {/* Main Responsive Layout: Motion Graphics (Desktop Left) + Shifted Form (Right) */}
      <main className="w-full flex-1 flex flex-col justify-center">
        <OnboardingView
          suggestedName={suggestedName}
          userEmail={user.email}
          welcomeGreeting={t("welcomeGreeting", { name: displayName ?? "" })}
          title={t("title")}
          subtitle={t("subtitle")}
          signedInAsText={t("signedInAs", { email: user.email ?? "" })}
          signOutText={t("signOutAndSwitchAccount")}
        />
      </main>

      {/* Security Footer */}
      <footer className="w-full max-w-6xl flex items-center justify-between text-[11px] text-muted-foreground z-20 pt-2 border-t border-border/40">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{tAuth("footerDataNote")}</span>
        </div>
      </footer>
    </div>
  );
}
