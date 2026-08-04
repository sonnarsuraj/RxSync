"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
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
import { recordPayment, type PaymentFormState } from "@/lib/actions/customers";
import { formatCurrency } from "@/lib/utils";

const initialState: PaymentFormState = {};

export function RecordPaymentDialog({
  customerId,
  currentBalance,
  trigger,
}: {
  customerId: number;
  currentBalance?: number;
  trigger: React.ReactElement;
}) {
  const t = useTranslations("Customers");
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const action = recordPayment.bind(null, customerId);
  const [state, formAction, pending] = useActionState(action, initialState);

  useAutoClose(state, () => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form key={open ? "open" : "closed"} action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("recordPaymentTitle")}</DialogTitle>
            <DialogDescription>{t("recordPaymentDescription")}</DialogDescription>
          </DialogHeader>

          {typeof currentBalance === "number" ? (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t("creditBalance")}: </span>
              <span className="font-semibold">{formatCurrency(currentBalance)}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor="amount">{t("amount")}</Label>
            <Input
              id="amount"
              name="amount" defaultValue={""}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
            />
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
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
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
