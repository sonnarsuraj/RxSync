"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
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
import {
  createSupplier,
  updateSupplier,
  type SupplierFormState,
} from "@/lib/actions/suppliers";

type Supplier = {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  gst_no: string | null;
  address: string | null;
};

const initialState: SupplierFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  invalidPhone: "errorInvalidPhone",
  invalidGstin: "errorInvalidGstin",
  saveFailed: "errorSaveFailed",
  duplicateSupplier: "errorDuplicateSupplier",
  invalidOpeningBalance: "errorInvalidOpeningBalance",
  balanceNotAllowed: "errorBalanceNotAllowed",
};

export function SupplierFormDialog({
  supplier,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  onCreated,
  allowOpeningBalance = false,
}: {
  supplier?: Supplier;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (supplier: { id: number; name: string }) => void;
  /** New suppliers only: adds a second step for the amount the store already owes them from before RxSync. */
  allowOpeningBalance?: boolean;
}) {
  const t = useTranslations("Suppliers");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const action = supplier
    ? updateSupplier.bind(null, supplier.id)
    : createSupplier;
  const [state, formAction, pending] = useActionState(action, initialState);

  // Two-step "Add supplier": step 1 = details, step 2 = optional existing payable. Both steps live in ONE form (the
  // inactive step is only hidden), so every field is submitted together and a skipped step 2 is just empty.
  const twoStep = allowOpeningBalance && !supplier;
  const [step, setStep] = useState<1 | 2>(1);
  const formRef = useRef<HTMLFormElement>(null);
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  // Every way of closing goes through here so the next "Add supplier" always starts on step 1.
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setStep(1);
  }
  useAutoClose(state, () => changeOpen(false));

  const prevStateRef = useRef(state);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success && typeof state.success === "object") {
        onCreated?.(state.success);
      }
      if (state.success && state.balanceError) {
        toast.warning(t("balanceNotSaved"), { duration: 10000 });
      }
    }
  }, [state, onCreated, t]);

  function goToBalanceStep() {
    if (formRef.current?.reportValidity()) setStep(2);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[90dvh] w-[95vw] sm:max-w-xl p-0 gap-0 overflow-hidden">
        <form
          ref={formRef}
          key={open ? `open-${supplier ? JSON.stringify(supplier) : "new"}` : "closed"}
          action={formAction}
          onKeyDown={(e) => {
            // Enter in a text box on step 1 means "next", not "save without a balance".
            if (twoStep && step === 1 && e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
              e.preventDefault();
              goToBalanceStep();
            }
          }}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{supplier ? t("editTitle") : t("addTitle")}</DialogTitle>
              <DialogDescription>
                {twoStep ? (step === 1 ? t("openingStep1") : t("openingStep2")) : t("formDescription")}
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className={step === 1 ? "space-y-4" : "hidden"}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">{t("name")}</Label>
              <Input id="name" name="name" defaultValue={supplier?.name} required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="contactPerson">{t("contactPerson")}</Label>
                <Input
                  id="contactPerson"
                  name="contactPerson"
                  autoComplete="name"
                  defaultValue={supplier?.contact_person ?? ""}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="phone">{t("phone")}</Label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  maxLength={10}
                  defaultValue={supplier?.phone ?? ""}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstNo">{t("gstNo")}</Label>
              <Input
                id="gstNo"
                name="gstNo"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={15}
                defaultValue={supplier?.gst_no ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="address">{t("address")}</Label>
              <Input
                id="address"
                name="address"
                autoComplete="street-address"
                defaultValue={supplier?.address ?? ""}
              />
            </div>
            </div>

            {twoStep ? (
              <div className={step === 2 ? "space-y-4" : "hidden"}>
                <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                  {t("openingHint")}
                </div>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-sm font-medium">{t("openingTypeLabel")}</legend>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="radio" name="openingType" value="owes" defaultChecked className="accent-[var(--primary)]" />
                    {t("openingOwes")}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="radio" name="openingType" value="advance" className="accent-[var(--primary)]" />
                    {t("openingAdvance")}
                  </label>
                </fieldset>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="openingAmount">{t("openingAmount")}</Label>
                    <Input
                      id="openingAmount"
                      name="openingAmount"
                      type="number"
                      min="0"
                      max="99999999.99"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="openingAsOf">{t("openingAsOf")}</Label>
                    <Input id="openingAsOf" name="openingAsOf" type="date" max={today} />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="openingNote">{t("openingNote")}</Label>
                  <Input id="openingNote" name="openingNote" maxLength={200} placeholder={t("openingNotePlaceholder")} />
                </div>
              </div>
            ) : null}

            {state.error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(errorKeys[state.error] ?? "errorSaveFailed")}
              </p>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
            {twoStep && step === 2 ? (
              <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={pending}>
                {t("openingBack")}
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
                {tCommon("cancel")}
              </Button>
            )}
            {twoStep && step === 1 ? (
              <>
                <Button type="submit" variant="outline" disabled={pending} loading={pending}>
                  {pending ? tCommon("loading") : t("openingSaveWithout")}
                </Button>
                <Button type="button" onClick={goToBalanceStep} disabled={pending}>
                  {t("openingNext")}
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={pending} loading={pending}>
                {pending ? tCommon("loading") : tCommon("save")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
