import { getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { type SubscriptionDisplay } from "@/lib/subscription-status";

export async function SubscriptionCard({ subscription }: { subscription: SubscriptionDisplay }) {
  const t = await getTranslations("Settings");
  const { status, statusLabel, isTrial, planLabel, daysRemaining, daysElapsed, trialEndsAt } = subscription;
  const blocked = status === "past_due" || status === "suspended" || status === "canceled";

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
            <a href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Upgrade%20my%20plan" className="mt-1">
              <Button size="sm" variant="outline">
                {t("subscriptionContactButton")}
              </Button>
            </a>
          </div>
        ) : blocked ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
            <p className="text-sm font-semibold text-destructive">{statusLabel}</p>
            <a href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Account%20status" className="mt-1">
              <Button size="sm" variant="outline">
                {t("subscriptionContactButton")}
              </Button>
            </a>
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
