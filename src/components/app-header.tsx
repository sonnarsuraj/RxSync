import { UserNav } from "@/components/user-nav";
import { HeaderTitle } from "@/components/header-title";
import { getCurrentProfile } from "@/lib/auth/get-profile";

export async function AppHeader({ subtitle }: { subtitle?: string } = {}) {
  const profile = await getCurrentProfile();
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4 sm:px-5 sticky top-0 z-30">
      <h1 className="truncate font-heading text-lg font-bold sm:text-[19px]">
        {subtitle ?? <HeaderTitle />}
      </h1>
      <span className="ml-auto hidden shrink-0 text-xs text-muted-foreground sm:inline">{today}</span>
      {profile && <UserNav profile={profile} />}
    </header>
  );
}
