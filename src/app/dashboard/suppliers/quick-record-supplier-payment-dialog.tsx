"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAutoClose } from "@/hooks/use-auto-close";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaymentFormFields } from "@/components/payment-form-fields";
import { PartySearchList, type PartyOption } from "@/components/party-search-list";
import { recordSupplierPayment, getSuppliersForPayment, type SupplierPaymentFormState } from "@/lib/actions/suppliers";

const initialState: SupplierPaymentFormState = {};

function SupplierPaymentStep({
  supplierId,
  currentBalance,
  partyName,
  onDone,
  onBack,
}: {
  supplierId: number;
  currentBalance: number;
  partyName: string;
  onDone: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("Suppliers");
  const tCommon = useTranslations("Common");
  const [amount, setAmount] = useState("");
  const action = recordSupplierPayment.bind(null, supplierId);
  const [state, formAction, pending] = useActionState(action, initialState);

  useAutoClose(state, onDone);

  return (
    <PaymentFormFields
      formKey="quick-payment-form"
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
      onCancel={onDone}
      headerExtra={
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-foreground">{partyName}</span>
          <button
            type="button"
            onClick={onBack}
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            {t("paymentChangeSupplier")}
          </button>
        </div>
      }
    />
  );
}

export function QuickRecordSupplierPaymentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Suppliers");
  const tCommon = useTranslations("Common");
  const [parties, setParties] = useState<PartyOption[] | null>(null);
  const [selected, setSelected] = useState<PartyOption | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getSuppliersForPayment().then((data) => {
      if (!cancelled) setParties(data);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setSelected(null);
      setParties(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {selected ? (
          <SupplierPaymentStep
            key={selected.id}
            supplierId={selected.id}
            currentBalance={selected.balance}
            partyName={selected.name}
            onDone={() => handleOpenChange(false)}
            onBack={() => setSelected(null)}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("recordPaymentTitle")}</DialogTitle>
              <DialogDescription>{t("paymentSearchDescription")}</DialogDescription>
            </DialogHeader>
            <PartySearchList
              parties={parties ?? []}
              onSelect={setSelected}
              searchPlaceholder={t("paymentSearchPlaceholder")}
              noResultsText={t("paymentSearchNoResults")}
              loadingText={tCommon("loading")}
              loading={parties === null}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
