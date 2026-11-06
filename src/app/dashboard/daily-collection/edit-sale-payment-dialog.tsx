"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Search } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { cn, formatCurrency } from "@/lib/utils";
import { getSalePaymentContext, updateSalePaymentMode, type SalePaymentContext } from "@/lib/actions/billing";
import { getCustomersForPayment, type CustomerPaymentOption } from "@/lib/actions/customers";

type PaymentMode = "cash" | "card" | "upi" | "credit";

const REASON_MAX = 300;

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Whole rupees or up to 2 decimals; anything else (incl. empty) is invalid, never silently 0. */
function parseAmount(text: string) {
  const trimmed = text.trim();
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? Number(trimmed) : NaN;
}

/**
 * Highest amount paid the server accepts (update_sale_payment): the bill
 * total, except a customer bill already holding an advance (paid > total)
 * may keep or reduce it while it stays on that same customer.
 */
function maxPaidFor(ctx: SalePaymentContext, customerId: number | null) {
  return ctx.customerId !== null && customerId === ctx.customerId ? Math.max(ctx.total, ctx.amountPaid) : ctx.total;
}

/**
 * Edit Payment: corrects a completed bill's payment mode / amount paid /
 * customer. Always loads the bill fresh on open (callers' row data can be
 * stale) and the server rejects the save if the bill changed since. Rules
 * mirror update_sale_payment: owner/pharmacist, reason required,
 * 0 <= paid <= bill total, a customer for any Udhaar, no customer change
 * once the bill has a return.
 */
export function EditSalePaymentDialog({
  saleId,
  open,
  onOpenChange,
}: {
  saleId: number;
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

  const [ctx, setCtx] = useState<SalePaymentContext | null | undefined>(undefined);
  const [customers, setCustomers] = useState<CustomerPaymentOption[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [amountText, setAmountText] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  // The customer list stays closed until "Change customer" is tapped: a bill that already has a customer keeps it, and a
  // stray tap while scrolling the list can no longer move the bill to someone else.
  const [changingCustomer, setChangingCustomer] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  // Load the bill + customer list each time the dialog opens (or after a
  // "changed elsewhere" rejection), and seed the form from the fresh bill.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([getSalePaymentContext(saleId), getCustomersForPayment()]).then(([fresh, list]) => {
      if (cancelled) return;
      setCtx(fresh);
      setCustomers(list);
      if (fresh) {
        setMode(fresh.paymentMode);
        setAmountText(fresh.amountPaid.toFixed(2));
        setAmountTouched(false);
        setCustomerId(fresh.customerId);
        setChangingCustomer(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, saleId, reloadKey]);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    onOpenChange(next);
    if (!next) {
      setCtx(undefined);
      setReason("");
      setCustomerQuery("");
    }
  }

  function pickMode(next: PaymentMode) {
    setMode(next);
    // Untouched amount follows the mode like billing does; the bill's own
    // mode keeps its recorded amount (capped to the total).
    if (!amountTouched && ctx) {
      const amount = next === ctx.paymentMode ? Math.min(ctx.amountPaid, maxPaidFor(ctx, ctx.customerId)) : next === "credit" ? 0 : ctx.total;
      setAmountText(amount.toFixed(2));
    }
  }

  if (!open) return null;

  const loading = ctx === undefined;
  const amount = parseAmount(amountText);
  const parsedCredit = ctx && Number.isFinite(amount) ? round2(ctx.total - amount) : 0;
  // The picker is only on screen when Udhaar needs a customer or the bill
  // already has one; a pick left behind on a hidden picker must not move the bill.
  const showCustomerPicker = parsedCredit > 0 || ctx?.customerId != null;
  const effectiveCustomerId = showCustomerPicker ? customerId : (ctx?.customerId ?? null);
  const customerChanged = ctx ? effectiveCustomerId !== ctx.customerId : false;
  const maxPaid = ctx ? maxPaidFor(ctx, effectiveCustomerId) : 0;
  const amountValid = ctx ? Number.isFinite(amount) && amount <= maxPaid : false;
  const newCredit = ctx && amountValid ? round2(ctx.total - amount) : 0;
  const needsCustomer = newCredit > 0;
  const customerLocked = !!ctx?.hasReturns;
  const changed =
    !!ctx && (mode !== ctx.paymentMode || (amountValid && amount !== ctx.amountPaid) || customerChanged);

  const oldCustomer = customers?.find((c) => c.id === ctx?.customerId) ?? null;
  const newCustomer = customers?.find((c) => c.id === effectiveCustomerId) ?? null;
  // Negative = an advance this bill holds (Edit Bill "keep as advance").
  const oldCredit = ctx && ctx.customerId !== null ? round2(ctx.total - ctx.amountPaid) : 0;
  // What the customer's balance becomes (same-customer delta, or fresh posting after a move).
  const creditDelta = customerChanged ? newCredit : round2(newCredit - oldCredit);
  const balanceAfter = newCustomer ? round2(Number(newCustomer.balance) + creditDelta) : null;
  const overLimit =
    !!newCustomer && newCustomer.creditLimit !== null && creditDelta > 0 && balanceAfter !== null && balanceAfter > newCustomer.creditLimit;

  let blocker: string | null = null;
  if (ctx) {
    if (!amountValid) blocker = Number.isFinite(amount) ? t("editPaymentAboveTotal") : t("editPaymentEnterAmount");
    else if (mode === "credit" && amountValid && newCredit <= 0) blocker = t("editPaymentCreditNeedsDue");
    else if (needsCustomer && effectiveCustomerId === null) blocker = t("customerRequiredForCredit");
    else if (!changed) blocker = t("editPaymentNothingChanged");
    else if (!reason.trim()) blocker = t("editPaymentReasonRequired");
  }

  const filteredCustomers = (customers ?? []).filter((c) => {
    const term = customerQuery.trim().toLowerCase();
    return !term || c.name.toLowerCase().includes(term) || (c.phone ?? "").includes(term);
  });

  async function handleSave() {
    if (!ctx || blocker) return;
    if (customerChanged && ctx.customerId !== null) {
      const from = oldCustomer?.name ?? ctx.customerName ?? t("editPaymentWalkIn");
      const to = newCustomer?.name ?? "";
      if (!window.confirm(t("editPaymentConfirmMove", { from, to }))) return;
    }
    setPending(true);
    const result = await updateSalePaymentMode({
      saleId,
      paymentMode: mode,
      amountPaid: amount,
      customerId: effectiveCustomerId,
      reason: reason.trim(),
      expectedUpdatedAt: ctx.updatedAt,
    });
    setPending(false);
    if (result.error) {
      toast.error(t(result.error));
      if (result.error === "editPaymentStale") setReloadKey((k) => k + 1);
      return;
    }
    toast.success(t("editPaymentUpdated"));
    handleOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b bg-card p-5">
          <DialogTitle>{t("editPaymentTitle")}</DialogTitle>
          <DialogDescription>
            {ctx ? `${ctx.saleNumber} · ${t("editPaymentSaleTotalLabel")} ${formatCurrency(ctx.total)}` : t("editPaymentDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <p className="text-sm text-muted-foreground">{tCommon("loading")}</p>
          ) : !ctx ? (
            <p className="text-sm text-destructive">{t("editPaymentSaleNotFound")}</p>
          ) : !ctx.canEdit ? (
            <p className="text-sm text-muted-foreground">{t("editPaymentNotAuthorized")}</p>
          ) : (
            <>
              {ctx.amountPaid > ctx.total && ctx.customerId === null ? (
                <p className="flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {t("editPaymentRecordedAboveTotal", { amount: formatCurrency(ctx.amountPaid) })}
                </p>
              ) : null}

              <div className="space-y-2">
                <Label>{t("paymentMode")}</Label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(MODE_LABEL) as PaymentMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => pickMode(m)}
                      className={
                        mode === m
                          ? "cursor-pointer rounded-lg border border-primary bg-primary py-2 text-xs font-semibold text-primary-foreground"
                          : "cursor-pointer rounded-lg border border-border bg-card py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent"
                      }
                    >
                      {MODE_LABEL[m]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-sale-amount-paid">{t("amountPaid")}</Label>
                <Input
                  id="edit-sale-amount-paid"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  aria-invalid={!amountValid}
                  onChange={(e) => {
                    setAmountTouched(true);
                    setAmountText(e.target.value.replace(/[^\d.]/g, ""));
                  }}
                />
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <button type="button" className="font-medium text-primary underline" onClick={() => { setAmountTouched(true); setAmountText(ctx.total.toFixed(2)); }}>
                    {t("editPaymentFullyPaid", { amount: formatCurrency(ctx.total) })}
                  </button>
                  <button type="button" className="font-medium text-primary underline" onClick={() => { setAmountTouched(true); setAmountText("0.00"); }}>
                    {t("editPaymentNothingPaid")}
                  </button>
                </div>
                {mode === "credit" && amountValid && newCredit <= 0 ? (
                  <p className="text-xs font-medium text-destructive" role="alert">
                    {t("editPaymentCreditNeedsDue")}
                  </p>
                ) : null}
                {!amountValid ? (
                  <p className="text-xs font-medium text-destructive" role="alert">
                    {Number.isFinite(amount) ? t("editPaymentAboveTotal") : t("editPaymentEnterAmount")}
                  </p>
                ) : null}
              </div>

              {showCustomerPicker ? (
                <div className="space-y-1.5">
                  <Label>{t("editPaymentCustomerLabel")}</Label>
                  {customerLocked ? (
                    <p className="text-xs text-muted-foreground">
                      {(oldCustomer?.name ?? ctx.customerName ?? t("editPaymentWalkIn"))} — {t("editPaymentCustomerLockedReturns")}
                    </p>
                  ) : (
                    ctx.customerId !== null && !changingCustomer && !customerChanged ? (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                        <span className="min-w-0 truncate font-medium">{oldCustomer?.name ?? ctx.customerName ?? ""}</span>
                        <button type="button" className="shrink-0 text-xs font-medium text-primary underline" onClick={() => setChangingCustomer(true)}>
                          {t("editPaymentChangeCustomer")}
                        </button>
                      </div>
                    ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          className="pl-9"
                          placeholder={t("editPaymentSearchCustomer")}
                          value={customerQuery}
                          onChange={(e) => setCustomerQuery(e.target.value)}
                          autoComplete="off"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto rounded-md border border-border">
                        {customers === null ? (
                          <p className="p-3 text-xs text-muted-foreground">{tCommon("loading")}</p>
                        ) : filteredCustomers.length === 0 ? (
                          <p className="p-3 text-xs text-muted-foreground">{t("editPaymentNoCustomers")}</p>
                        ) : (
                          filteredCustomers.map((c) => {
                            const bal = Number(c.balance);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setCustomerId(c.id)}
                                className={cn(
                                  "flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-sm last:border-b-0",
                                  customerId === c.id ? "bg-primary/10 font-semibold" : "hover:bg-muted",
                                )}
                              >
                                <span className="min-w-0 truncate">
                                  {c.name}
                                  {c.phone ? <span className="text-xs text-muted-foreground"> · {c.phone}</span> : null}
                                </span>
                                <span className={cn("shrink-0 text-xs", bal > 0 ? "text-destructive" : "text-muted-foreground")}>
                                  {bal > 0
                                    ? t("editPaymentDue", { amount: formatCurrency(bal) })
                                    : bal < 0
                                      ? t("editPaymentAdvance", { amount: formatCurrency(-bal) })
                                      : t("editPaymentNoDues")}
                                  {c.creditLimit !== null ? ` · ${t("editPaymentLimit", { amount: formatCurrency(c.creditLimit) })}` : ""}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                      {ctx.customerId !== null && customerId !== ctx.customerId ? (
                        <button type="button" className="text-xs font-medium text-primary underline" onClick={() => setCustomerId(ctx.customerId)}>
                          {t("editPaymentKeepCustomer", { name: oldCustomer?.name ?? ctx.customerName ?? "" })}
                        </button>
                      ) : null}
                    </>
                    )
                  )}
                </div>
              ) : null}

              {amountValid && changed ? (
                <div
                  className={cn(
                    "space-y-1 rounded-md border px-3 py-2 text-sm",
                    overLimit ? "border-destructive/50 bg-destructive/5" : "border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15",
                  )}
                >
                  {customerChanged && ctx.customerId !== null && oldCredit > 0 ? (
                    <p>{t("editPaymentRemovedFrom", { amount: formatCurrency(oldCredit), name: oldCustomer?.name ?? ctx.customerName ?? "" })}</p>
                  ) : null}
                  {newCustomer && creditDelta !== 0 ? (
                    <p className="font-medium">
                      {creditDelta > 0
                        ? t("editPaymentAddedTo", { amount: formatCurrency(creditDelta), name: newCustomer.name })
                        : t("editPaymentReducedFor", { amount: formatCurrency(-creditDelta), name: newCustomer.name })}
                      {balanceAfter !== null ? ` ${t("editPaymentBalanceAfter", { amount: formatCurrency(balanceAfter) })}` : ""}
                    </p>
                  ) : null}
                  {!newCustomer || creditDelta === 0 ? <p>{t("editPaymentNoUdhaarChange")}</p> : null}
                  {overLimit ? <p className="text-xs font-medium text-destructive">{t("creditLimitExceededError")}</p> : null}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="edit-sale-payment-reason">{t("editPaymentReasonLabel")}</Label>
                <Textarea
                  id="edit-sale-payment-reason"
                  rows={2}
                  maxLength={REASON_MAX}
                  value={reason}
                  placeholder={t("editPaymentReasonPlaceholder")}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              {blocker ? <p className="text-xs text-muted-foreground">{blocker}</p> : null}
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t bg-card p-4">
          <Button type="button" variant="outline" disabled={pending} onClick={() => handleOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          {ctx && ctx.canEdit ? (
            <Button type="button" onClick={handleSave} disabled={pending || !!blocker} loading={pending}>
              {pending ? tCommon("loading") : tCommon("save")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
