import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { BackupButton } from "./backup-button";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const t = await getTranslations("Backup");
  const profile = await getCurrentProfile();
  const intro = <PageIntro title={t("title")} description={t("subtitle")} />;
  if (!profile?.store_id || profile.role !== "owner") {
    return (
      <div className="space-y-4">
        {intro}
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{t("ownerOnly")}</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {intro}
      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        <h2 className="text-base font-semibold">{t("includesTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("includes")}</p>
        <p className="text-sm text-muted-foreground">{t("costNote")}</p>
        <p className="text-sm text-muted-foreground">{t("limitNote")}</p>
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          {t("privacyNote")}
        </p>
        <BackupButton />
        <p className="text-xs text-muted-foreground">{t("tip")}</p>
      </section>
    </div>
  );
}
