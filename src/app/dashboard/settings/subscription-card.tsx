import { getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, AlertTriangle, MessageCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { type SubscriptionDisplay } from "@/lib/subscription-status";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

export async function SubscriptionCard({
  subscription,
  storeName = "my pharmacy",
}: {
  subscription: SubscriptionDisplay;
  storeName?: string;
}) {
  const t = await getTranslations("Settings");
  const tCommon = await getTranslations("Common");
  const { status, statusLabel, isTrial, planLabel, daysRemaining, daysElapsed, trialEndsAt } = subscription;
  const blocked = status === "past_due" || status === "suspended" || status === "canceled";

  // Same manual upgrade path as the trial badge dialog and the trial-ended
  // page — kept consistent since the badge dialog's own "View Settings"
  // button sends people here directly. Two different messages, not one
  // reused for both states: a `blocked` store (past_due/suspended/canceled)
  // was very possibly already ON Pro and just needs the account resolved —
  // "I'd like to upgrade to Pro" is the wrong ask to put in their mouth if
  // they're already a paying customer with a lapsed payment.
  const trialWhatsappUrl = buildWhatsAppShareUrl(
    SUPPORT_WHATSAPP_NUMBER,
    `Hi RxSync team, I'd like to upgrade "${storeName}" to the Pro plan.`,
  );
  const blockedWhatsappUrl = buildWhatsAppShareUrl(
    SUPPORT_WHATSAPP_NUMBER,
    `Hi RxSync team, "${storeName}" needs help with its account status (currently: ${statusLabel}). Please assist.`,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {blocked ? (
            <AlertTriangle className="h-4 w-4 text-destructive" />
          ) : isTrial ? (
            <CalendarClock className="h-4 w-4 text-warning" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-success" />
          )}
          {t("subscriptionTitle")}
        </CardTitle>
        <CardDescription>
          {isTrial ? t("subscriptionTrialDescription") : t("subscriptionActiveDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={planLabel === "Pro" ? "default" : "secondary"}>{planLabel}</Badge>
          <Badge
            variant={
              isTrial
                ? "warning"
                : status === "past_due"
                ? "warning"
                : status === "suspended" || status === "canceled"
                ? "destructive"
                : "success"
            }
          >
            {statusLabel}
          </Badge>
        </div>

        {isTrial ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className={`text-sm font-semibold ${daysRemaining !== null && daysRemaining <= 3 ? "text-destructive" : "text-warning"}`}>
              {daysRemaining === 0
                ? t("subscriptionEndsToday")
                : t("subscriptionDaysRemaining", { count: daysRemaining ?? 0 })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("subscriptionTrialProgress", { day: daysElapsed + 1 })}
              {trialEndsAt ? ` · ${t("subscriptionEndsOn", { date: formatDate(trialEndsAt) })}` : ""}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <a href={trialWhatsappUrl} target="_blank" rel="noopener noreferrer">
                <Button size="sm" className="gap-1.5 bg-success text-success-foreground hover:bg-success/90">
                  <MessageCircle className="h-3.5 w-3.5" />
                  {tCommon("whatsappUpgradeButton")}
                </Button>
              </a>
              <a href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Upgrade%20my%20plan">
                <Button size="sm" variant="outline">
                  {t("subscriptionContactButton")}
                </Button>
              </a>
            </div>
          </div>
        ) : blocked ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
            <p className="text-sm font-semibold text-destructive">{statusLabel}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <a href={blockedWhatsappUrl} target="_blank" rel="noopener noreferrer">
                <Button size="sm" className="gap-1.5 bg-success text-success-foreground hover:bg-success/90">
                  <MessageCircle className="h-3.5 w-3.5" />
                  {tCommon("whatsappSupportButton")}
                </Button>
              </a>
              <a href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Account%20status">
                <Button size="sm" variant="outline">
                  {t("subscriptionContactButton")}
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("subscriptionMemberSince", { days: daysElapsed })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
