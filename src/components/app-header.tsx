import { BellDot, Pill, ShieldCheck } from "lucide-react";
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
  const roleLabel = profile?.role.replace(/_/g, " ");

  return (
    <header className="shell-panel-strong flex flex-col gap-4 px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_18px_36px_-20px_color-mix(in_oklch,var(--primary)_70%,transparent)]">
            <Pill className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-heading text-xl font-semibold tracking-[-0.04em]">
                {t("appName")}
              </span>
              {subtitle ? (
                <span className="rounded-full border border-white/70 bg-white/70 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {subtitle}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              {t("workspaceDescription")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-2 text-xs text-muted-foreground sm:flex">
            <BellDot className="h-3.5 w-3.5 text-primary" />
            {t("reviewExpiringStock")}
          </div>
          <LanguageSwitcher />
          <SignOutButton />
        </div>
      </div>

      {profile ? (
        <div className="soft-divider -mx-4 -mb-4 mt-1 px-4 pt-1 sm:-mx-5 sm:px-5">
          <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Avatar size="sm" title={profile.full_name}>
                <AvatarFallback>{getInitials(profile.full_name)}</AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-semibold text-foreground">{profile.full_name}</p>
                <p className="text-xs capitalize tracking-[0.16em] text-muted-foreground">
                  {roleLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-white/65 bg-white/70 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-success" />
              {t("accessFiltered")}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
