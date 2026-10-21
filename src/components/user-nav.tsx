"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Settings, LogOut, Globe, ListChecks } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { locales, localeLabels, type Locale } from "@/i18n/config";
import { setLocale } from "@/lib/actions/locale";
import { SignOutDialog } from "@/components/sign-out-dialog";
import { type SubscriptionDisplay } from "@/lib/subscription-status";
import { formatDate } from "@/lib/utils";

interface UserNavProps {
  profile: {
    full_name: string;
    role: string;
    store_id?: number | null;
  };
  subscription?: SubscriptionDisplay | null;
  unseenFeedbackCount?: number;
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials ?? "").toUpperCase();
}

export function UserNav({ profile, subscription, unseenFeedbackCount = 0 }: UserNavProps) {
  const t = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [signOutOpen, setSignOutOpen] = useState(false);

  const roleLabel = profile.role.replace(/_/g, " ");

  function handleLanguageChange(next: string) {
    if (!next || next === locale) return;
    startTransition(async () => {
      await setLocale(next as Locale);
      router.refresh();
    });
  }

  function handleSettingsClick() {
    router.push("/dashboard/settings");
  }

  function handleMyFeedbackClick() {
    router.push("/dashboard/feedback");
  }

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card max-sm:size-10 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" />
        }
      >
        <Avatar size="sm" title={profile.full_name}>
          <AvatarFallback className="bg-transparent text-xs font-semibold text-primary">
            {getInitials(profile.full_name)}
          </AvatarFallback>
        </Avatar>
        {unseenFeedbackCount > 0 ? (
          <span
            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-destructive"
            aria-label={t("unseenFeedbackReply", { count: unseenFeedbackCount })}
          />
        ) : null}
      </DropdownMenuTrigger>
      
      <DropdownMenuContent className="w-56" align="end" sideOffset={8}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">{profile.full_name}</p>
              <p className="text-xs leading-none text-muted-foreground capitalize">
                {roleLabel}
              </p>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>

        {subscription ? (
          <>
            <DropdownMenuSeparator />
            <div
              onClick={() => router.push("/dashboard/settings?tab=subscription")}
              className="px-2 py-1.5 cursor-pointer hover:bg-accent rounded-md transition-colors"
              title="Click to view subscription details"
            >
              {subscription.isTrial ? (
                <>
                  <p
                    className={`text-xs font-semibold ${
                      subscription.daysRemaining !== null && subscription.daysRemaining <= 3
                        ? "text-destructive"
                        : "text-warning"
                    }`}
                  >
                    {subscription.daysRemaining === 0
                      ? t("trialEndsToday")
                      : t("trialDaysLeft", { count: subscription.daysRemaining ?? 0 })}
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                    {t("trialDayOf", { day: subscription.daysElapsed + 1, total: subscription.daysElapsed + (subscription.daysRemaining ?? 0) })}
                    {subscription.trialEndsAt ? ` · ${t("trialEndsOn", { date: formatDate(subscription.trialEndsAt) })}` : ""}
                  </p>
                </>
              ) : (
                <p className={`text-xs font-medium ${
                  subscription.status === "past_due"
                    ? "text-warning"
                    : subscription.status === "suspended" || subscription.status === "canceled"
                    ? "text-destructive"
                    : "text-success"
                }`}>
                  {subscription.planLabel} plan · {subscription.statusLabel}
                  {subscription.paidUntil ? (
                    <span className="mt-0.5 block text-[0.6875rem] font-normal text-muted-foreground">
                      {t("paidUntilLabel")}: {formatDate(subscription.paidUntil)}
                    </span>
                  ) : null}
                </p>
              )}
            </div>
          </>
        ) : null}

        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={handleSettingsClick}>
            <Settings className="mr-2 h-4 w-4" />
            <span>{t("settings")}</span>
          </DropdownMenuItem>

          {profile.store_id ? (
            <DropdownMenuItem onClick={handleMyFeedbackClick}>
              <ListChecks className="mr-2 h-4 w-4" />
              <span>{t("myFeedback")}</span>
              {unseenFeedbackCount > 0 ? (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive/15 px-1.5 text-[0.6875rem] font-semibold text-destructive">
                  {unseenFeedbackCount}
                </span>
              ) : null}
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Globe className="mr-2 h-4 w-4" />
              <span>{t("language") || "Language"}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={locale} onValueChange={handleLanguageChange}>
                  {locales.map((code) => (
                    <DropdownMenuRadioItem key={code} value={code}>
                      {localeLabels[code]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        
        <DropdownMenuSeparator />
        
        {/* Opened a beat after the menu closes: opening in the same tick lets the menu's close
            (focus return / outside-press) dismiss the dialog before it ever shows. */}
        <DropdownMenuItem onClick={() => window.setTimeout(() => setSignOutOpen(true), 150)}>
          <LogOut className="mr-2 h-4 w-4" />
          <span>{t("signOut")}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
      {/* Outside the menu on purpose: the menu unmounts its items when it closes. */}
      <SignOutDialog open={signOutOpen} onOpenChange={setSignOutOpen} />
    </>
  );
}
