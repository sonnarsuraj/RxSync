import { getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, AlertTriangle, MessageCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/utils";
import { type SubscriptionDisplay } from "@/lib/subscription-status";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { createClient } from "@/lib/supabase/server";
import { PayOnline } from "@/components/pay-online";

export async function SubscriptionCard({
  subscription,
  storeName = "my pharmacy",
  storeId,
  canPay = false,
}: {
  subscription: SubscriptionDisplay;
  storeName?: string;
  storeId?: number | null;
  /** Owner of a real store: may pay online with Razorpay. */
  canPay?: boolean;
}) {
  const t = await getTranslations("Settings");
  const tSession = await getTranslations("Session");
  const tCommon = await getTranslations("Common");
  const tPay = await getTranslations("Payments");
  const { status, statusLabel, isTrial, planLabel, daysRemaining, daysElapsed, trialEndsAt } = subscription;
  const blocked = status === "past_due" || status === "suspended" || status === "canceled";

  // Owners only via RLS (subscription_payments_owner_select). The explicit
  // store filter matters for an impersonating platform admin, whose admin
  // policy can read every store's payments.
  const supabase = await createClient();
  const { data: payments } = storeId
    ? await supabase
        .from("subscription_payments")
        .select("id, receipt_number, amount, method, paid_on, period_start, period_end, voided_at")
        .eq("store_id", storeId)
        .order("paid_on", { ascending: false })
        .limit(36)
    : { data: [] };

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

        {subscription.planTerm ? (
          <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-sm font-semibold">
              {tSession("packageLabel")}: {tSession(subscription.planTerm === "6m" ? "package6m" : "package12m")}
            </p>
            <p className="text-xs text-muted-foreground">
              {tSession(subscription.planTerm === "6m" ? "package6mPerks" : "package12mPerks")}
            </p>
          </div>
        ) : null}

        {isTrial ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-3">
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
          <div className="flex flex-col gap-1">
            {subscription.paidUntil ? (
              <p
                className={`text-sm font-semibold ${
                  subscription.inGrace ? "text-destructive" : subscription.renewalDue ? "text-warning" : "text-foreground"
                }`}
              >
                {tCommon("paidUntilLabel")}: {formatDate(subscription.paidUntil)}
                {subscription.inGrace
                  ? ` · ${tCommon("paymentOverdueGrace", { count: subscription.graceDaysLeft ?? 0 })}`
                  : null}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t("subscriptionMemberSince", { days: daysElapsed })}
            </p>
          </div>
        )}

        {canPay ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <p className="text-xs font-semibold text-foreground">
              {isTrial || planLabel !== "Pro" || status === "past_due" ? tPay("payTitle") : tPay("manageTitle")}
            </p>
            <PayOnline storeName={storeName} storeId={storeId} />
            <p className="text-center text-[11px] text-muted-foreground">{tPay("payOtherWays")}</p>
          </div>
        ) : null}

        {canPay || (payments && payments.length > 0) ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <p className="text-xs font-semibold text-foreground">{tPay("historyTitle")}</p>
            {payments && payments.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-border">
                {payments.map((p) => {
                  const days = Math.round((new Date(p.period_end).getTime() - new Date(p.period_start).getTime()) / 86_400_000);
                  const pkg = days > 270 ? tPay("package12m") : tPay("package6m");
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/60 px-3 py-2.5 text-xs last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className={`font-semibold ${p.voided_at ? "text-muted-foreground line-through" : "text-foreground"}`}>
                          {pkg} · {p.receipt_number}
                        </p>
                        <p className="text-muted-foreground">
                          {formatDate(p.paid_on)} · {formatDate(p.period_start)} – {formatDate(p.period_end)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <Badge variant={p.voided_at ? "destructive" : "success"}>
                          {p.voided_at ? tPay("statusVoid") : tPay("statusPaid")}
                        </Badge>
                        <span className="font-semibold tabular-nums">{formatCurrency(Number(p.amount))}</span>
                        <a
                          href={`/subscription-receipt/${p.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-border px-2 py-1 font-medium text-primary hover:bg-muted"
                        >
                          {tPay("download")}
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                {tPay("historyEmpty")}
              </p>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
