"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { useAutoClose } from "@/hooks/use-auto-close";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { PaymentFormFields } from "@/components/payment-form-fields";
import { recordSupplierPayment, type SupplierPaymentFormState } from "@/lib/actions/suppliers";

const initialState: SupplierPaymentFormState = {};

export function RecordSupplierPaymentDialog({
  supplierId,
  currentBalance,
  trigger,
}: {
  supplierId: number;
  currentBalance?: number;
  trigger: React.ReactElement;
}) {
  const t = useTranslations("Suppliers");
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const action = recordSupplierPayment.bind(null, supplierId);
  const [state, formAction, pending] = useActionState(action, initialState);

  useAutoClose(state, () => {
    setOpen(false);
    setAmount("");
  });

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setAmount("");
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <PaymentFormFields
          formKey={open ? "open" : "closed"}
          formAction={formAction}
          pending={pending}
          state={state}
          amount={amount}
          onAmountChange={setAmount}
          currentBalance={currentBalance}
          paymentModes
      balanceLabel={t("outstandingBalance")}
          t={t}
          tCommon={tCommon}
          onCancel={() => handleOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
