"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Settings, LogOut, Globe, MessageSquarePlus, ListChecks } from "lucide-react";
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
import { signOut } from "@/lib/actions/auth";
import { type SubscriptionDisplay } from "@/lib/subscription-status";
import { formatDate } from "@/lib/utils";
import { FeedbackDialog } from "@/components/feedback-dialog";

interface UserNavProps {
  profile: {
    full_name: string;
    role: string;
    store_id?: number | null;
  };
  subscription?: SubscriptionDisplay | null;
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials ?? "").toUpperCase();
}

export function UserNav({ profile, subscription }: UserNavProps) {
  const t = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const roleLabel = profile.role.replace(/_/g, " ");

  function handleLanguageChange(next: string) {
    if (!next || next === locale) return;
    startTransition(async () => {
      await setLocale(next as Locale);
      router.refresh();
    });
  }

  function handleSignOut() {
    startTransition(() => signOut());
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
          <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" />
        }
      >
        <Avatar size="sm" title={profile.full_name}>
          <AvatarFallback className="bg-transparent text-xs font-semibold text-primary">
            {getInitials(profile.full_name)}
          </AvatarFallback>
        </Avatar>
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
            <div className="px-2 py-1.5">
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
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {t("trialDayOf", { day: subscription.daysElapsed + 1 })}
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
            <>
              <DropdownMenuItem onClick={() => setFeedbackOpen(true)}>
                <MessageSquarePlus className="mr-2 h-4 w-4" />
                <span>{t("sendFeedback")}</span>
              </DropdownMenuItem>

              <DropdownMenuItem onClick={handleMyFeedbackClick}>
                <ListChecks className="mr-2 h-4 w-4" />
                <span>{t("myFeedback")}</span>
              </DropdownMenuItem>
            </>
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
        
        <DropdownMenuItem onClick={handleSignOut} disabled={isPending}>
          <LogOut className="mr-2 h-4 w-4" />
          <span>{t("signOut")}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <FeedbackDialog storeId={profile.store_id ?? null} open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </>
  );
}
