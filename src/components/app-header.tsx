import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SignOutButton } from "@/components/sign-out-button";

export async function AppHeader({ subtitle }: { subtitle?: string }) {
  const t = await getTranslations("Common");

  return (
    <header className="flex items-center justify-between border-b px-4 py-3 sm:px-6">
      <div>
        <span className="text-lg font-semibold">{t("appName")}</span>
        {subtitle ? (
          <span className="ml-2 text-sm text-muted-foreground">{subtitle}</span>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <LanguageSwitcher />
        <SignOutButton />
      </div>
    </header>
  );
}
