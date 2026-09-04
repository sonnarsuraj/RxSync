import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSafeRedirectPath } from "@/lib/utils";
import { MFAChallengeForm } from "./mfa-challenge-form";

export default async function MFAChallengePage(props: {
  searchParams: Promise<{ next?: string }>;
}) {
  const searchParams = await props.searchParams;
  const t = await getTranslations("Auth");
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totpFactor = factors?.totp.find((f) => f.status === "verified");

  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  // If user doesn't have MFA enrolled or is already at aal2 level, send to dashboard
  if (!totpFactor || assurance?.currentLevel === "aal2") {
    redirect(isSafeRedirectPath(searchParams.next) ? searchParams.next : "/dashboard");
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background p-6 md:p-10">
      <div className="w-full max-w-sm flex flex-col gap-6">
        <div className="flex flex-col items-center text-center gap-2">
          {/* Official Wordmark 5: Forest & Lime Fresh branding */}
          <div className="flex items-center gap-1">
            <span className="text-2xl font-bold tracking-tight text-[#14532d]">Rx</span>
            <span className="text-2xl font-bold tracking-tight text-[#84cc16]">Sync</span>
          </div>

          <h1 className="text-xl font-bold text-foreground">{t("mfaTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("mfaSubtitle")}</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          <MFAChallengeForm factorId={totpFactor.id} next={searchParams.next} />
        </div>
      </div>
    </div>
  );
}
