"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Sparkles, Mail, MessageCircle, ArrowRight, Clock, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PayOnline } from "@/components/pay-online";
import { type SubscriptionDisplay } from "@/lib/subscription-status";
import { formatDate } from "@/lib/utils";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

interface HeaderTrialBadgeProps {
  subscription: SubscriptionDisplay;
  storeName?: string;
  storeId?: number | null;
  /** The owner can pay online from this dialog. */
  canPay?: boolean;
}

export function HeaderTrialBadge({ subscription, storeName = "Pharmacy Store", storeId, canPay = false }: HeaderTrialBadgeProps) {
  const t = useTranslations("Common");
  const tPay = useTranslations("Payments");
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!subscription || (!subscription.isTrial && subscription.status !== "past_due" && !subscription.renewalDue)) {
    return null;
  }

  // A paying store nearing (or just past) its paid-until date: renewal
  // reminder, then a red "overdue" countdown through the grace period.
  const isRenewal = !subscription.isTrial && subscription.status !== "past_due" && subscription.renewalDue;
  const daysRemaining = subscription.daysRemaining ?? 0;
  const isUrgent = isRenewal
    ? subscription.inGrace || (subscription.paidDaysLeft ?? 0) <= 2
    : daysRemaining <= 3 || subscription.status === "past_due";

  const supportEmail = "support.rxsync@gmail.com";

  const emailSubject = encodeURIComponent(`Subscription Upgrade Request - ${storeName}`);
  const emailBody = encodeURIComponent(
    `Hello RxSync Support,\n\nPlease assist in upgrading our store subscription.\nStore Name: ${storeName}\nStore ID: ${storeId || "N/A"}\n\nThank you!`,
  );
  const emailUrl = `mailto:${supportEmail}?subject=${emailSubject}&body=${emailBody}`;

  const whatsappMessage = `Hi RxSync team, I'd like to upgrade "${storeName}" to the Pro plan.${
    storeId ? ` (Store ID: ${storeId})` : ""
  }`;
  const whatsappUrl = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, whatsappMessage);

  const handleGoToSettings = () => {
    setOpen(false);
    router.push("/dashboard/settings?tab=subscription");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`group flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border transition-all cursor-pointer shadow-2xs hover:scale-102 ${
          isUrgent
            ? "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/20"
            : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 hover:bg-amber-500/20"
        }`}
        title="Click to view trial & upgrade options"
      >
        {isUrgent ? <AlertTriangle className="h-3.5 w-3.5 animate-pulse shrink-0" /> : <Clock className="h-3.5 w-3.5 shrink-0" />}
        <span>
          {isRenewal
            ? subscription.inGrace
              ? t("paymentOverdueGrace", { count: subscription.graceDaysLeft ?? 0 })
              : t("renewsInDays", { count: Math.max(0, subscription.paidDaysLeft ?? 0) })
            : subscription.status === "past_due"
            ? t("paymentPastDue")
            : daysRemaining === 0
            ? t("trialEndsToday")
            : t("trialShortLeft", { count: daysRemaining })}
        </span>
        {canPay && isUrgent ? (
          <span className="hidden rounded-full bg-destructive px-2 py-0.5 text-[10px] font-bold text-white sm:inline">{tPay("upgradeNow")}</span>
        ) : (
          <Sparkles className="h-3 w-3 opacity-60 group-hover:opacity-100 transition-opacity" />
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>{t("upgradeDialogTitle", { storeName })}</DialogTitle>
                <DialogDescription>
                  {subscription.isTrial
                    ? t("trialDayOf", { day: subscription.daysElapsed + 1, total: subscription.daysElapsed + daysRemaining })
                    : t("subscriptionStatusLabel")}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">
            <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">{t("currentPlanLabel")}</span>
                <span className="font-semibold text-foreground">
                  {t("planWithStatus", { plan: subscription.planLabel, status: subscription.statusLabel })}
                </span>
              </div>

              {subscription.paidUntil ? (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">{t("paidUntilLabel")}</span>
                  <span className="font-medium text-foreground">{formatDate(subscription.paidUntil)}</span>
                </div>
              ) : null}

              {subscription.trialEndsAt ? (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">{t("trialPeriodEnds")}</span>
                  <span className="font-medium text-foreground">{formatDate(subscription.trialEndsAt)}</span>
                </div>
              ) : null}

              <div className="pt-2 border-t border-border/60">
                <p className="text-xs font-semibold text-foreground mb-1">{t("proFeaturesTitle")}</p>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                  <li>{t("proFeaturePos")}</li>
                  <li>{t("proFeatureInventory")}</li>
                  <li>{t("proFeatureWhatsapp")}</li>
                  <li>{t("proFeatureGst")}</li>
                  <li>{t("proFeatureAudit")}</li>
                </ul>
              </div>
            </div>

            {canPay ? <PayOnline storeName={storeName} storeId={storeId} /> : null}

            <div className="grid grid-cols-1 gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-success hover:bg-success/90 text-success-foreground font-medium py-2.5 px-4 text-xs transition-colors shadow-xs"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{t("whatsappUpgradeButton")}</span>
              </a>
              <a
                href={emailUrl}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card hover:bg-accent text-foreground font-medium py-2.5 px-4 text-xs transition-colors"
              >
                <Mail className="h-4 w-4" />
                <span>{t("emailSupportButton", { email: supportEmail })}</span>
              </a>
            </div>
          </div>

          <DialogFooter className="flex-row sm:justify-between items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button variant="outline" size="sm" onClick={handleGoToSettings} className="gap-1 text-xs">
              <span>{t("viewSettingsButton")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
