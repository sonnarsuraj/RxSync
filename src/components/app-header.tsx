import { Bell, Pill, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Input } from "@/components/ui/input";
import { UserNav } from "@/components/user-nav";
import { getCurrentProfile } from "@/lib/auth/get-profile";

export async function AppHeader({ subtitle }: { subtitle?: string } = {}) {
  const t = await getTranslations("Common");
  const profile = await getCurrentProfile();

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b bg-background/95 backdrop-blur px-4 sm:px-6 sticky top-0 z-30">
      {/* Desktop Search / Left Section */}
      <div className="hidden sm:flex flex-1 items-center gap-4 max-w-md">
        {subtitle ? (
          <span className="shrink-0 text-sm font-medium text-muted-foreground">{subtitle}</span>
        ) : null}
        <div className="relative w-full">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder={`${t("search")}...`}
            className="w-full rounded-lg bg-muted/50 pl-9 focus-visible:bg-background transition-colors"
          />
        </div>
      </div>

      {/* Mobile Logo */}
      <div className="flex items-center gap-2 sm:hidden">
         <Pill className="h-6 w-6 text-primary" />
         <span className="font-heading text-lg font-bold">{t("appName")}</span>
      </div>
      
      {/* Spacer for mobile */}
      <div className="sm:hidden flex-1" />

      {/* Right Section: Actions & Profile */}
      <div className="flex items-center gap-2 sm:gap-4">
          <button type="button" className="relative flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted transition-colors active:scale-95">
            <Bell className="h-4 w-4 text-muted-foreground" />
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-destructive border-2 border-background" />
          </button>
          
          {profile && (
            <div className="pl-2 sm:border-l ml-1 flex items-center">
              <UserNav profile={profile} />
            </div>
          )}
      </div>
    </header>
  );
}
