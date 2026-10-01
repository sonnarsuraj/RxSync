"use client";

import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReasonConfirmDialog } from "@/components/reason-confirm-dialog";
import { reverseCustomerPayment, reverseSupplierPayment } from "@/lib/actions/corrections";
import { formatCurrency } from "@/lib/utils";

export function ReversePaymentButton({
  party,
  partyId,
  transactionId,
  amount,
}: {
  party: "customer" | "supplier";
  partyId: number;
  transactionId: number;
  amount: number;
}) {
  const t = useTranslations("Corrections");

  return (
    <ReasonConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="icon"
          title={t("reversePayment")}
          className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Undo2 className="h-4 w-4" />
        </Button>
      }
      title={t("reversePaymentTitle", { amount: formatCurrency(amount) })}
      description={t(party === "customer" ? "reverseCustomerPaymentDescription" : "reverseSupplierPaymentDescription")}
      confirmLabel={t("reversePaymentConfirm")}
      successMessage={t("reversePaymentSuccess")}
      onConfirm={(reason) =>
        party === "customer"
          ? reverseCustomerPayment({ transactionId, reason, customerId: partyId })
          : reverseSupplierPayment({ transactionId, reason, supplierId: partyId })
      }
    />
  );
}
