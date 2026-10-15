"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CreditCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GST_PERCENT, PLAN_PRICE, inr, withGst, type PlanTerm } from "@/lib/plans";

type RazorpaySuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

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

/** Owner-only "pay for a package" buttons: create order -> Razorpay modal -> verify on the server. */
export function PayOnline({
  storeName,
  phone,
  storeId,
}: {
  storeName?: string;
  phone?: string | null;
  storeId?: number | null;
}) {
  const t = useTranslations("Payments");
  const isKishorTest = storeId === 39;
  const [busy, setBusy] = useState<PlanTerm | "verifying" | null>(null);

  async function pay(planTerm: PlanTerm) {
    if (busy) return;
    setBusy(planTerm);
    try {
      const orderRes = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTerm }),
      });
      const order = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        toast.error(order.error ?? t("startFailed"));
        setBusy(null);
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
        description: t(planTerm === "6m" ? "package6m" : "package12m"),
        prefill: { name: order.store_name ?? storeName ?? undefined, contact: phone ?? undefined },
        theme: { color: "#5f7a5a" },
        handler: async (response: RazorpaySuccess) => {
          setBusy("verifying");
          try {
            const res = await fetch("/api/razorpay/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(response),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              toast.error(data.error ?? t("verifyFailed"));
              setBusy(null);
              return;
            }
            toast.success(t("success"));
            window.location.assign("/dashboard");
          } catch {
            toast.error(t("verifyFailed"));
            setBusy(null);
          }
        },
        modal: {
          // User closed the modal without paying.
          ondismiss: () => {
            setBusy(null);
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

  const options: PlanTerm[] = ["6m", "12m"];
  return (
    <div className="flex w-full flex-col gap-2">
      {options.map((term) => (
        <Button
          key={term}
          type="button"
          variant={term === "12m" ? "default" : "outline"}
          className="h-auto w-full justify-between gap-2 py-2"
          disabled={busy !== null}
          onClick={() => pay(term)}
        >
          <span className="flex items-center gap-2">
            {busy === term || busy === "verifying" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            {t(term === "6m" ? "package6m" : "package12m")}
          </span>
          <span className="text-right text-xs leading-tight">
            {isKishorTest ? "₹1 (Live Test)" : inr(withGst(PLAN_PRICE[term]))}
            {!isKishorTest && GST_PERCENT > 0 ? (
              <>
                <br />
                <span className="opacity-80">{t("inclGst", { percent: GST_PERCENT })}</span>
              </>
            ) : null}
          </span>
        </Button>
      ))}
      <p className="text-center text-xs text-muted-foreground">
        {busy === "verifying" ? t("verifying") : t("secureNote")}
      </p>
    </div>
  );
}
