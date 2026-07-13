import { Pill } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SignOutButton } from "@/components/sign-out-button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { getCurrentProfile } from "@/lib/auth/get-profile";

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials ?? "").toUpperCase();
}

export async function AppHeader({ subtitle }: { subtitle?: string }) {
  const t = await getTranslations("Common");
  const profile = await getCurrentProfile();

  return (
    <header className="flex items-center justify-between border-b px-4 py-3 sm:px-6">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Pill className="h-4 w-4" />
        </div>
        <span className="text-lg font-semibold">{t("appName")}</span>
        {subtitle ? (
          <span className="ml-1 hidden text-sm text-muted-foreground sm:inline">
            {subtitle}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <LanguageSwitcher />
        {profile ? (
          <Avatar size="sm" title={profile.full_name}>
            <AvatarFallback>{getInitials(profile.full_name)}</AvatarFallback>
          </Avatar>
        ) : null}
        <SignOutButton />
      </div>
    </header>
  );
}
