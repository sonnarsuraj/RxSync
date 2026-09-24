import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { RESEND_COOLDOWN_SECONDS, getPendingEmail, secondsUntilResend } from "@/lib/auth/pending-email";
import { VerifyEmailForm } from "./verify-email-form";

export default async function VerifyEmailPage() {
  const t = await getTranslations("Auth");
  const email = await getPendingEmail("verify");
  const initialCooldown = await secondsUntilResend("verify");

  return (
    <AuthShell
      below={
        <p className="text-xs text-muted-foreground">
          <Link href="/login" className="font-bold text-primary hover:underline underline-offset-2">
            {t("backToLogin")}
          </Link>
        </p>
      }
    >
      <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">{t("verifyTitle")}</h1>
        <p className="text-xs text-muted-foreground max-w-[320px]">
          {email ? t("verifySubtitle", { email }) : t("verifySubtitleNoEmail")}
        </p>
      </div>

      <VerifyEmailForm
        email={email}
        initialCooldown={initialCooldown}
        cooldownSeconds={RESEND_COOLDOWN_SECONDS}
      />
    </AuthShell>
  );
}
