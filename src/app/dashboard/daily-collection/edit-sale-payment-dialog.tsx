"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/utils";
import { updateSalePaymentMode } from "@/lib/actions/billing";
import { getCustomersForPayment } from "@/lib/actions/customers";

type PaymentMode = "cash" | "card" | "upi" | "credit";

const ERROR_KEY: Record<string, string> = {
  creditLimitExceededError: "creditLimitExceededError",
  customerRequiredForCredit: "customerRequiredForCredit",
  cannotEditNonCompletedSale: "editPaymentCannotEditNonCompleted",
  saleNotFound: "editPaymentSaleNotFound",
  customerNotFound: "editPaymentCustomerNotFound",
  notAuthorized: "editPaymentNotAuthorized",
  invalidInput: "editPaymentInvalidInput",
  saveFailed: "editPaymentSaveFailed",
};

export function EditSalePaymentDialog({
  saleId,
  total,
  currentMode,
  currentAmountPaid,
  currentCustomerId,
  currentCustomerName,
  open,
  onOpenChange,
}: {
  saleId: number;
  total: number;
  currentMode: PaymentMode;
  currentAmountPaid: number;
  currentCustomerId: number | null;
  currentCustomerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Billing");
  const tCommon = useTranslations("Common");
  const router = useRouter();

  const MODE_LABEL: Record<PaymentMode, string> = {
    cash: t("paymentCash"),
    card: t("paymentCard"),
    upi: t("paymentUpi"),
    credit: t("paymentCredit"),
  };

  const [mode, setMode] = useState<PaymentMode>(currentMode);
  const [amountPaid, setAmountPaid] = useState(currentAmountPaid.toFixed(2));
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [customerId, setCustomerId] = useState(currentCustomerId?.toString() ?? "");
  const [customers, setCustomers] = useState<{ id: number; name: string; phone: string | null }[] | null>(null);
  const [pending, setPending] = useState(false);

  // No effect needed to re-seed state per sale: the parent only renders this
  // component at all while `editingSale` is set, and the table underneath is
  // covered by the open dialog, so a user can never jump from editing one
  // sale straight to another — every open is a fresh mount, and the useState
  // initializers above already run with that sale's current values.

  // Fetch-on-open, not inside onOpenChange — this dialog is opened externally
  // (a row's edit button flipping the `open` prop), so onOpenChange never
  // fires for that. Same pattern as EditPurchaseDetailsDialog.
  useEffect(() => {
    if (!open || customers) return;
    let cancelled = false;
    getCustomersForPayment().then((list) => {
      if (!cancelled) setCustomers(list);
    });
    return () => {
      cancelled = true;
    };
  }, [open, customers]);

  // Untouched default: preserve the sale's actual current amount_paid as
  // long as the mode hasn't changed (e.g. opening this just to reassign the
  // customer on an already-credit, partially-paid sale must not silently
  // reset amount_paid to 0) — only switch to a fresh-sale-style default
  // (0 for credit, full total otherwise) once the user actively picks a
  // different mode than the sale already had.
  function defaultAmountPaidFor(candidateMode: PaymentMode) {
    return candidateMode === currentMode ? currentAmountPaid : candidateMode === "credit" ? 0 : total;
  }

  const effectiveAmountPaid = amountPaidTouched ? parseFloat(amountPaid) || 0 : defaultAmountPaidFor(mode);
  const creditAmount = Math.max(0, total - effectiveAmountPaid);

  async function handleSave() {
    if (creditAmount > 0 && !customerId) {
      toast.error(t("customerRequiredForCredit"));
      return;
    }
    setPending(true);
    const result = await updateSalePaymentMode({
      saleId,
      paymentMode: mode,
      amountPaid: effectiveAmountPaid,
      customerId: customerId ? Number(customerId) : null,
    });
    setPending(false);
    if (result.error) {
      toast.error(t(ERROR_KEY[result.error] ?? "editPaymentSaveFailed"));
      return;
    }
    toast.success(t("editPaymentUpdated"));
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("editPaymentTitle")}</DialogTitle>
          <DialogDescription>{t("editPaymentDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>{t("paymentMode")}</Label>
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(MODE_LABEL) as PaymentMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={
                    mode === m
                      ? "rounded-lg border border-primary bg-primary py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
                      : "rounded-lg border border-border bg-card py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent cursor-pointer"
                  }
                >
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="edit-sale-amount-paid">{t("amountPaid")}</Label>
              {amountPaidTouched ? (
                <button
                  type="button"
                  onClick={() => {
                    setAmountPaidTouched(false);
                    setAmountPaid(defaultAmountPaidFor(mode).toFixed(2));
                  }}
                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  {t("editPaymentResetToDefault")}
                </button>
              ) : null}
            </div>
            <Input
              id="edit-sale-amount-paid"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amountPaidTouched ? amountPaid : effectiveAmountPaid}
              onChange={(e) => {
                setAmountPaidTouched(true);
                setAmountPaid(e.target.value);
              }}
            />
            <p className="text-xs text-muted-foreground">
              {t("editPaymentSaleTotalLabel")} {formatCurrency(total)}
              {creditAmount > 0 ? ` · ${t("editPaymentWillBeOnUdhaar", { amount: formatCurrency(creditAmount) })}` : ""}
            </p>
          </div>

          {creditAmount > 0 ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-sale-customer">{t("editPaymentCustomerLabel")}</Label>
              <Select value={customerId} onValueChange={(v) => setCustomerId(v ?? "")}>
                <SelectTrigger id="edit-sale-customer">
                  <SelectValue placeholder={t("editPaymentSelectCustomer")}>
                    {(value: string | null) => {
                      const customer = customers?.find((c) => String(c.id) === value);
                      return customer
                        ? `${customer.name}${customer.phone ? ` (${customer.phone})` : ""}`
                        : currentCustomerId && String(currentCustomerId) === value
                          ? currentCustomerName
                          : t("editPaymentSelectCustomer");
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(customers ?? []).map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name} {c.phone ? `(${c.phone})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={pending}>
            {pending ? tCommon("loading") : tCommon("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
