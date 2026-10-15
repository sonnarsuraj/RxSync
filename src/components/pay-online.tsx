"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpCircle, CheckCircle2, CreditCard, Loader2, Mail, MailCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PLAN_MONTHS, inr, type PlanTerm } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import type { BillingState, BlockedQuote, Quote } from "@/lib/billing-quote";

type RazorpaySuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

type Activation = {
  receiptId: number;
  receiptNumber: string;
  term: PlanTerm;
  kind: "new" | "renew" | "upgrade";
  amount: number;
  credit: number;
  periodStart: string;
  periodEnd: string;
  needsReview: boolean;
};

type Problem =
  | { kind: "pending"; payload: RazorpaySuccess }
  | { kind: "failed"; message?: string };

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const SUPPORT_EMAIL = "support.rxsync@gmail.com";
const SETTINGS_URL = "/dashboard/settings?tab=subscription";

const isBlocked = (q: Quote | BlockedQuote): q is BlockedQuote => "blocked" in q;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rupees = (paise: number) => inr(Math.round(paise) / 100);

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Owner-only "pay for a package" section. Shows what the store is on, the options that make sense for it
 * (new / extend / upgrade with credit), a confirmation step with the exact amount and dates, then
 * Razorpay, then a success or a clear "we are confirming" screen. All amounts come from the server.
 */
export function PayOnline({
  storeName,
  phone,
}: {
  storeName?: string;
  phone?: string | null;
  storeId?: number | null;
}) {
  const t = useTranslations("Payments");
  const [state, setState] = useState<BillingState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirmTerm, setConfirmTerm] = useState<PlanTerm | null>(null);
  const [busy, setBusy] = useState<"creating" | "verifying" | null>(null);
  const [success, setSuccess] = useState<Activation | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [checking, setChecking] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch("/api/razorpay/quote", { cache: "no-store" });
      if (!res.ok) throw new Error("quote");
      setState((await res.json()) as BillingState);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  // Paid but the plan didn't change (tab closed, activation failed)? Ask the server to find and finish it.
  const reconcile = useCallback(async () => {
    try {
      const res = await fetch("/api/razorpay/reconcile", { method: "POST" });
      if (!res.ok) return null;
      const data = (await res.json()) as { activated?: Activation[] };
      return data.activated?.length ? data.activated[data.activated.length - 1] : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      void loadState();
      void reconcile().then((found) => {
        if (found && !cancelled) {
          setSuccess(found);
          void loadState();
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [loadState, reconcile]);

  async function confirmPayment(response: RazorpaySuccess) {
    setBusy("verifying");
    setProblem(null);
    // Activation is idempotent, so retrying is safe: a slow database or a brief network drop shouldn't
    // turn a successful payment into a scary message.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch("/api/razorpay/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(response),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setBusy(null);
          setSuccess(data as Activation);
          void loadState();
          return;
        }
        if (data.code === "failed" || data.code === "invalid") {
          setBusy(null);
          setProblem({ kind: "failed", message: data.error });
          return;
        }
      } catch {
        // network drop: fall through to the retry
      }
      await wait(1500 * (attempt + 1));
    }
    const found = await reconcile();
    setBusy(null);
    if (found) {
      setSuccess(found);
      void loadState();
    } else {
      setProblem({ kind: "pending", payload: response });
    }
  }

  async function checkAgain(payload: RazorpaySuccess) {
    setChecking(true);
    try {
      const res = await fetch("/api/razorpay/verify-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setProblem(null);
        setSuccess(data as Activation);
        void loadState();
        return;
      }
      const found = await reconcile();
      if (found) {
        setProblem(null);
        setSuccess(found);
        void loadState();
        return;
      }
      toast(t("stillPending"));
    } finally {
      setChecking(false);
    }
  }

  async function startPayment(term: PlanTerm) {
    if (busy) return;
    setBusy("creating");
    try {
      const orderRes = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTerm: term }),
      });
      const order = await orderRes.json().catch(() => ({}));
      if (orderRes.status === 409 && order.code === "already_paid" && order.activation) {
        setConfirmTerm(null);
        setBusy(null);
        setSuccess(order.activation as Activation);
        void loadState();
        return;
      }
      if (!orderRes.ok) {
        toast.error(order.error ?? t("startFailed"));
        setBusy(null);
        setConfirmTerm(null);
        void loadState(); // the plan may have changed under us
        return;
      }
      if (!(await loadCheckout()) || !window.Razorpay) {
        toast.error(t("scriptFailed"));
        setBusy(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: "RxSync",
        description: t(term === "6m" ? "package6m" : "package12m"),
        prefill: { name: order.store_name ?? storeName ?? undefined, contact: phone ?? undefined },
        theme: { color: "#5f7a5a" },
        handler: (response: RazorpaySuccess) => {
          setConfirmTerm(null);
          void confirmPayment(response);
        },
        modal: {
          // User closed the window without paying.
          ondismiss: () => {
            setBusy((b) => (b === "creating" ? null : b));
            toast(t("cancelled"));
          },
        },
      });
      rzp.on("payment.failed", (res) => {
        toast.error(res.error?.description || t("paymentFailed"));
      });
      rzp.open();
    } catch {
      toast.error(t("startFailed"));
      setBusy(null);
    }
  }

  function finish() {
    window.location.assign(SETTINGS_URL);
  }

  const pkgLabel = (term: PlanTerm) => t(term === "6m" ? "package6m" : "package12m");

  // ---- inline section ----
  let body: React.ReactNode;
  if (loadFailed && !state) {
    body = <p className="text-center text-sm text-muted-foreground">{t("loadFailed")}</p>;
  } else if (!state) {
    body = (
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t("loading")}
      </p>
    );
  } else if (state.locked) {
    body = <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{t("locked")}</p>;
  } else if (Object.values(state.quotes).every((q) => isBlocked(q) && q.reason === "no_expiry")) {
    body = <p className="text-sm text-muted-foreground">{t("noExpiry")}</p>;
  } else {
    body = (
      <div className="flex w-full flex-col gap-2">
        {state.currentTerm && state.paidUntil ? (
          <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-sm font-semibold">{t("planNow", { package: pkgLabel(state.currentTerm) })}</p>
            <p className="text-xs text-muted-foreground">
              {t("validUntil", { date: formatDate(state.paidUntil) })}
              {state.daysLeft !== null ? ` · ${t("daysLeft", { count: Math.max(state.daysLeft, 0) })}` : ""}
            </p>
          </div>
        ) : null}

        {(["12m", "6m"] as PlanTerm[]).map((term) => {
          const q = state.quotes[term];
          if (isBlocked(q)) {
            if (q.reason === "no_expiry") return null;
            return (
              <p key={term} className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                {pkgLabel(term)}: {q.reason === "downgrade" ? t("unavailable12") : t("upgradeTooEarly")}
              </p>
            );
          }
          const label =
            q.kind === "upgrade" ? t("optUpgrade", { package: pkgLabel(term) }) : q.kind === "renew" ? t("optRenew", { package: pkgLabel(term) }) : t("optNew", { package: pkgLabel(term) });
          const best = term === "12m" && q.kind !== "upgrade";
          return (
            <button
              key={term}
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirmTerm(term)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                term === "12m" ? "border-primary/50 bg-primary/5 hover:bg-primary/10" : "border-border bg-card hover:bg-muted/60"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {q.kind === "upgrade" ? <ArrowUpCircle className="h-5 w-5 shrink-0 text-primary" /> : <CreditCard className="h-5 w-5 shrink-0 text-muted-foreground" />}
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    {label}
                    {best ? <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">{t("optBadgeBest")}</span> : null}
                  </span>
                  <span className="block text-xs text-muted-foreground">{t("validUntil", { date: formatDate(q.endDate) })}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                {q.creditPaise > 0 ? <span className="block text-[11px] text-muted-foreground line-through">{rupees(q.listPaise)}</span> : null}
                <span className="text-sm font-bold">{rupees(q.amountPaise)}</span>
              </span>
            </button>
          );
        })}
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          {busy === "verifying" ? t("verifying") : t("secureNote")}
        </p>
      </div>
    );
  }

  // ---- confirmation dialog ----
  const cq = confirmTerm && state ? state.quotes[confirmTerm] : null;
  const confirmQuote = cq && !isBlocked(cq) ? cq : null;

  const helpText = t("needHelp", { email: SUPPORT_EMAIL, phone: SUPPORT_WHATSAPP_NUMBER });

  return (
    <>
      {body}

      <Dialog open={!!confirmQuote} onOpenChange={(open) => !open && busy === null && setConfirmTerm(null)}>
        <DialogContent className="sm:max-w-md">
          {confirmQuote ? (
            <>
              <DialogHeader>
                <DialogTitle>{confirmQuote.kind === "upgrade" ? t("confirmUpgradeTitle") : t("confirmTitle")}</DialogTitle>
                <DialogDescription>
                  {confirmQuote.kind === "upgrade" ? t("upgradeNote") : confirmQuote.kind === "renew" ? t("renewNote") : t("newNote")}
                </DialogDescription>
              </DialogHeader>
              <dl className="flex flex-col divide-y divide-dashed divide-border rounded-lg border border-border px-3 text-sm">
                <Row k={t("rowPackage")} v={`${pkgLabel(confirmQuote.term)} · ${PLAN_MONTHS[confirmQuote.term]}`} />
                <Row k={t("rowPrice")} v={rupees(confirmQuote.listPaise)} />
                {confirmQuote.creditPaise > 0 ? (
                  <Row k={t("rowCredit")} v={`− ${rupees(confirmQuote.creditPaise)}`} hint={t("creditDays", { count: confirmQuote.creditDays })} />
                ) : null}
                <Row k={t("rowStarts")} v={formatDate(confirmQuote.startDate)} />
                <Row k={t("rowEnds")} v={formatDate(confirmQuote.endDate)} />
                <Row k={t("rowPay")} v={rupees(confirmQuote.amountPaise)} strong />
              </dl>
              {confirmQuote.kind === "upgrade" ? <p className="text-xs text-muted-foreground">{t("upgradePerks")}</p> : null}
              <DialogFooter className="gap-2 sm:gap-2">
                <Button variant="outline" disabled={busy !== null} onClick={() => setConfirmTerm(null)}>
                  {t("cancel")}
                </Button>
                <Button disabled={busy !== null} onClick={() => startPayment(confirmQuote.term)} className="gap-2">
                  {busy === "creating" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {busy === "creating" ? t("starting") : t("payButton", { amount: rupees(confirmQuote.amountPaise) })}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* confirming the payment: a clear "do not close" state instead of a toast */}
      <Dialog open={busy === "verifying"}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-semibold">{t("verifying")}</p>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!success} onOpenChange={(open) => !open && finish()}>
        <DialogContent className="sm:max-w-md">
          {success ? (
            <>
              <div className="flex flex-col items-center gap-2 pt-2 text-center">
                <div className={`flex h-14 w-14 items-center justify-center rounded-full ${success.needsReview ? "bg-warning/15 text-warning" : "bg-success/15 text-success"}`}>
                  {success.needsReview ? <AlertTriangle className="h-7 w-7" /> : <CheckCircle2 className="h-7 w-7" />}
                </div>
                <DialogTitle className="text-lg">
                  {success.needsReview ? t("reviewTitle") : success.kind === "upgrade" ? t("successUpgradeTitle") : t("successTitle")}
                </DialogTitle>
                <DialogDescription>
                  {success.needsReview ? t("reviewBody") : t("successBody", { package: pkgLabel(success.term), date: formatDate(success.periodEnd) })}
                </DialogDescription>
              </div>
              <dl className="flex flex-col divide-y divide-dashed divide-border rounded-lg border border-border px-3 text-sm">
                <Row k={t("rowPackage")} v={`${pkgLabel(success.term)} · ${PLAN_MONTHS[success.term]}`} />
                <Row k={t("rowPaid")} v={inr(success.amount)} strong />
                <Row k={t("rowReceipt")} v={success.receiptNumber} />
                <Row k={t("rowStarts")} v={formatDate(success.periodStart)} />
                <Row k={t("rowEnds")} v={formatDate(success.periodEnd)} />
              </dl>
              <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                <MailCheck className="h-3.5 w-3.5" /> {t("emailNote")}
              </p>
              <DialogFooter className="gap-2 sm:gap-2">
                <a href={`/subscription-receipt/${success.receiptId}`} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" className="w-full">{t("viewReceipt")}</Button>
                </a>
                <Button onClick={finish}>{t("done")}</Button>
              </DialogFooter>
              <p className="text-center text-[11px] text-muted-foreground">{helpText}</p>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!problem} onOpenChange={(open) => !open && !checking && setProblem(null)}>
        <DialogContent className="sm:max-w-md">
          {problem ? (
            <>
              <div className="flex flex-col items-center gap-2 pt-2 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-warning/15 text-warning">
                  {problem.kind === "pending" ? <Mail className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
                </div>
                <DialogTitle className="text-lg">{problem.kind === "pending" ? t("pendingTitle") : t("failedTitle")}</DialogTitle>
                <DialogDescription>{problem.kind === "pending" ? t("pendingBody") : problem.message ?? t("failedBody")}</DialogDescription>
              </div>
              {problem.kind === "pending" ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-2 text-center text-xs text-muted-foreground">
                  {t("refLabel")}: <span className="font-mono font-semibold text-foreground">{problem.payload.razorpay_payment_id}</span>
                </p>
              ) : (
                <p className="text-center text-xs text-muted-foreground">{t("failedBody")}</p>
              )}
              <DialogFooter className="gap-2 sm:gap-2">
                {problem.kind === "pending" ? (
                  <Button disabled={checking} onClick={() => checkAgain(problem.payload)} className="gap-2">
                    {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {checking ? t("checking") : t("checkAgain")}
                  </Button>
                ) : (
                  <Button onClick={() => setProblem(null)}>{t("tryAgain")}</Button>
                )}
              </DialogFooter>
              <p className="text-center text-[11px] text-muted-foreground">{helpText}</p>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Row({ k, v, hint, strong }: { k: string; v: string; hint?: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <dt className="text-muted-foreground">
        {k}
        {hint ? <span className="block text-[11px]">{hint}</span> : null}
      </dt>
      <dd className={`text-right ${strong ? "text-base font-bold" : "font-semibold"}`}>{v}</dd>
    </div>
  );
}
