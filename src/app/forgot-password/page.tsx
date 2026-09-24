import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "./forgot-password-form";

export default async function ForgotPasswordPage() {
  const t = await getTranslations("Auth");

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
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">{t("forgotTitle")}</h1>
        <p className="text-xs text-muted-foreground max-w-[320px]">{t("forgotSubtitle")}</p>
      </div>

      <ForgotPasswordForm />
    </AuthShell>
  );
}
