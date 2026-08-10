"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { useAutoClose } from "@/hooks/use-auto-close";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recordSupplierPayment, type SupplierPaymentFormState } from "@/lib/actions/suppliers";
import { cn, formatCurrency } from "@/lib/utils";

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

  const balance = currentBalance ?? 0;
  const enteredAmount = Number(amount) || 0;
  const hasNoDues = balance <= 0;
  const overpaying = balance > 0 && enteredAmount > balance;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setAmount("");
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form key={open ? "open" : "closed"} action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("recordPaymentTitle")}</DialogTitle>
            <DialogDescription>{t("recordPaymentDescription")}</DialogDescription>
          </DialogHeader>

          {typeof currentBalance === "number" ? (
            <div
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                balance > 0 ? "border-warning/30 bg-warning/10" : "border-success/30 bg-success/10",
              )}
            >
              <p>
                <span className="text-muted-foreground">{t("outstandingBalance")}: </span>
                <span className="font-semibold">{formatCurrency(balance)}</span>
              </p>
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
            <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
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
              onChange={(e) => setAmount(e.target.value)}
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
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? tCommon("loading") : t("recordPayment")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
