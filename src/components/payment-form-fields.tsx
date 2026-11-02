"use client";

import { AlertTriangle } from "lucide-react";
import type { useTranslations } from "next-intl";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency } from "@/lib/utils";

type Translator = ReturnType<typeof useTranslations>;

// Shared by RecordPaymentDialog/RecordSupplierPaymentDialog (bound to one
// fixed party for the lifetime of the dialog) and the quick-payment dialogs'
// per-selection step components — every string here except `balanceLabel`
// is already byte-identical between the Customers and Suppliers i18n
// namespaces, so passing the resolved translator through is simpler than
// threading a dozen separate string props.
export function PaymentFormFields({
  formKey,
  formAction,
  pending,
  state,
  amount,
  onAmountChange,
  currentBalance,
  balanceLabel,
  t,
  tCommon,
  onCancel,
  headerExtra,
  paymentModes = false,
}: {
  formKey: string | number;
  formAction: (formData: FormData) => void;
  pending: boolean;
  state: { error?: string };
  amount: string;
  onAmountChange: (value: string) => void;
  currentBalance?: number;
  balanceLabel: string;
  t: Translator;
  tCommon: Translator;
  onCancel: () => void;
  headerExtra?: React.ReactNode;
  /** Ask how the money was paid (suppliers: cash paid comes out of the cash drawer). */
  paymentModes?: boolean;
}) {
  const balance = currentBalance ?? 0;
  const enteredAmount = Number(amount) || 0;
  const hasNoDues = balance <= 0;
  const overpaying = balance > 0 && enteredAmount > balance;

  return (
    <form key={formKey} action={formAction} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{t("recordPaymentTitle")}</DialogTitle>
        <DialogDescription>{t("recordPaymentDescription")}</DialogDescription>
      </DialogHeader>

      {headerExtra}

      {typeof currentBalance === "number" ? (
        <div
          className={cn(
            "rounded-lg border px-3 py-2 text-sm",
            balance > 0 ? "border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15" : "border-success/30 bg-success/10",
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{balanceLabel}: </span>
            {balance < 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/20 px-2 py-0.5 text-xs font-semibold text-success">
                <span>{t("advanceCreditLabel")}:</span>
                <span>{formatCurrency(Math.abs(balance))}</span>
              </span>
            ) : (
              <span className="font-semibold">{formatCurrency(balance)}</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {balance > 0
              ? t("dueBalanceNote")
              : balance < 0
                ? t("advanceBalanceNote", { amount: formatCurrency(Math.abs(balance)) })
                : t("settledBalanceNote")}
          </p>
        </div>
      ) : null}

      {hasNoDues ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t("noDuesWarning")}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="amount">{t("amount")}</Label>
        <Input
          id="amount"
          name="amount"
          value={amount}
          onChange={(e) => onAmountChange(e.target.value)}
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
        />
        {overpaying ? (
          <p className="text-xs text-warning">
            {t("overpaymentWarning", { amount: formatCurrency(enteredAmount - balance) })}
          </p>
        ) : null}
        {enteredAmount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("newBalancePreview", { amount: formatCurrency(balance - enteredAmount) })}
          </p>
        ) : null}
      </div>

      {paymentModes ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="paymentMode">{t("paymentMode")}</Label>
          <select
            id="paymentMode"
            name="paymentMode"
            defaultValue="cash"
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="cash">{t("modeCash")}</option>
            <option value="upi">{t("modeUpi")}</option>
            <option value="bank">{t("modeBank")}</option>
            <option value="other">{t("modeOther")}</option>
          </select>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="note">{t("note")}</Label>
        <Input id="note" name="note" defaultValue={""} autoComplete="off" />
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {t("errorSaveFailed")}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={pending} loading={pending}>
          {pending ? tCommon("loading") : t("recordPayment")}
        </Button>
      </DialogFooter>
    </form>
  );
}
