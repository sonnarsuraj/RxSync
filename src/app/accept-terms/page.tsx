import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { needsTermsAcceptance } from "@/lib/consent";
import { getTermsVersion } from "@/lib/auth/terms-status";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { AcceptTermsForm } from "./accept-terms-form";

/**
 * Shown at sign-in to anyone who has not accepted the current Terms and Privacy Policy: staff logins, stores set up by
 * the platform admin, and everyone again when the policy version changes. Outside /dashboard so it can't loop.
 */
export default async function AcceptTermsPage() {
  const t = await getTranslations("Auth");
  const profile = await getCurrentProfile(true);
  if (!profile) redirect("/login");
  // Same check as the dashboard gate (and the same answer), so the two can never send the person back and forth.
  if (!needsTermsAcceptance({ role: profile.role, terms_accepted_version: await getTermsVersion(profile.id) })) redirect("/dashboard");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-border bg-card p-6 shadow-xs">
        <BrandLogo size="md" />
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-xl font-bold">{t("acceptScreenTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("acceptScreenText")}</p>
        </div>
        <AcceptTermsForm />
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm" className="w-full text-xs text-muted-foreground">
            {t("acceptScreenSignOut")}
          </Button>
        </form>
      </div>
    </main>
  );
}
