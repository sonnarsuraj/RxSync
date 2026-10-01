"use client";

import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReasonConfirmDialog } from "@/components/reason-confirm-dialog";
import { voidSubscriptionPayment } from "@/lib/actions/admin-billing";

export function VoidPaymentButton({ paymentId, receipt }: { paymentId: number; receipt: string }) {
  return (
    <ReasonConfirmDialog
      trigger={
        <Button variant="ghost" size="icon" title="Void payment" className="h-7 w-7 text-muted-foreground hover:text-destructive">
          <Ban className="h-3.5 w-3.5" />
        </Button>
      }
      title={`Void ${receipt}?`}
      description="Use this for a payment entered by mistake. It stays on record marked VOID, and the store's paid-until date is recalculated from its remaining payments."
      confirmLabel="Void payment"
      successMessage="Payment voided"
      onConfirm={async (reason) => {
        const res = await voidSubscriptionPayment(paymentId, reason);
        return res.error ? { error: "saveFailed" } : {};
      }}
    />
  );
}
