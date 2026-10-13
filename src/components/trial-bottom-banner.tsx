"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, X } from "lucide-react";
import { HeaderTrialBadge } from "@/components/header-trial-badge";
import { type SubscriptionDisplay } from "@/lib/subscription-status";

interface TrialBottomBannerProps {
  subscription: SubscriptionDisplay;
  storeName: string;
  storeId?: number | null;
}

export function TrialBottomBanner({ subscription, storeName, storeId }: TrialBottomBannerProps) {
  const t = useTranslations("Common");
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || !subscription) return null;

  const daysRemaining = subscription.daysRemaining ?? 0;
  const isUrgent = (subscription.isTrial && daysRemaining <= 3) || subscription.status === "past_due";

  if (!isUrgent) return null;

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] sm:bottom-3 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-950/80 backdrop-blur-md p-3 shadow-lg flex items-center justify-between gap-3 text-foreground animate-in slide-in-from-bottom-5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
          <AlertTriangle className="h-4 w-4 animate-bounce" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-tight text-amber-900 dark:text-amber-200 truncate">
            {subscription.status === "past_due"
              ? t("subscriptionPastDueTitle")
              : daysRemaining === 0
              ? t("trialEndsTodayTitle")
              : t("trialEndsInDaysTitle", { count: daysRemaining })}
          </p>
          <p className="text-[0.6875rem] text-amber-800/80 dark:text-amber-300/80 truncate hidden sm:block">
            {t("trialBannerSubtext", { storeName })}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <HeaderTrialBadge subscription={subscription} storeName={storeName} storeId={storeId} />

        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 text-muted-foreground hover:text-foreground transition-colors rounded-lg"
          title={t("dismissBannerTitle")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
