import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { getPendingEmail } from "@/lib/auth/pending-email";
import { ResetPasswordForm } from "./reset-password-form";

export default async function ResetPasswordPage() {
  const t = await getTranslations("Auth");
  const email = await getPendingEmail("reset");

  return (
    <AuthShell
      below={
        <p className="text-xs text-muted-foreground">
          <Link href="/forgot-password" className="font-bold text-primary hover:underline underline-offset-2">
            {t("resetNoCode")}
          </Link>
        </p>
      }
    >
      <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">{t("resetTitle")}</h1>
        <p className="text-xs text-muted-foreground max-w-[320px]">
          {email ? t("resetSubtitle", { email }) : t("resetSubtitleNoEmail")}
        </p>
      </div>

      <ResetPasswordForm email={email} />
    </AuthShell>
  );
}
