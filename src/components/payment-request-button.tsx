"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { createPaymentRequestLink } from "@/lib/actions/payment-request";

// "Request payment": creates a signed link to the customer's pay page (live
// balance + UPI QR + "Pay with UPI app") and opens WhatsApp with a ready
// message. Without a phone number, the link is copied instead.
export function PaymentRequestButton({
  customerId,
  customerName,
  phone,
  size = "sm",
  variant = "outline",
  className,
  iconOnly = false,
}: {
  customerId: number;
  customerName: string;
  phone: string | null;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "default";
  className?: string;
  iconOnly?: boolean;
}) {
  const t = useTranslations("PaymentRequest");
  const [pending, start] = useTransition();

  function send() {
    const canWhatsApp = !!phone && isPlausiblePhone(phone);
    start(async () => {
      const r = await createPaymentRequestLink(customerId);
      if (r.error || !r.url) {
        toast.error(t("failed"));
        return;
      }
      const message = t("message", { name: customerName, store: r.storeName ?? "", amount: formatCurrency(Math.max(0, r.balance ?? 0)), url: r.url });
      if (canWhatsApp && phone) {
        // Not a pre-opened blank tab redirected later: phones leave that tab blank. The link exists now, so
        // WhatsApp opens from a fresh tap on this button instead, which phones always allow.
        const whatsappUrl = buildWhatsAppShareUrl(phone, message);
        toast.success(t("ready"), {
          action: { label: t("openWhatsApp"), onClick: () => window.open(whatsappUrl, "_blank", "noopener,noreferrer") },
          duration: 20000,
        });
      } else {
        try {
          await navigator.clipboard.writeText(message);
          toast.success(t("copied"));
        } catch {
          toast.message(r.url);
        }
      }
    });
  }

  return (
    <Button type="button" size={size} variant={variant} className={className} disabled={pending} onClick={send} title={t("label")}>
      <HandCoins className={iconOnly ? "h-4 w-4" : "mr-1.5 h-4 w-4"} />
      {iconOnly ? null : t("label")}
    </Button>
  );
}
