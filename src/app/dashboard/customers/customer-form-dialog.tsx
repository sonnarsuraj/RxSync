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
import { Textarea } from "@/components/ui/textarea";
import {
  createCustomer,
  updateCustomer,
  type CustomerFormState,
} from "@/lib/actions/customers";

type Customer = {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  area: string | null;
  credit_limit?: number | null;
  gst_number?: string | null;
  fssai_number?: string | null;
  drug_license_no?: string | null;
  date_of_birth?: string | null;
  allergies?: string | null;
  conditions?: string | null;
  profile_notes?: string | null;
};

const initialState: CustomerFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  invalidPhone: "errorInvalidPhone",
  saveFailed: "errorSaveFailed",
  duplicateCustomer: "errorDuplicateCustomer",
  invalidOpeningBalance: "errorInvalidOpeningBalance",
  balanceNotAllowed: "errorBalanceNotAllowed",
};

export function CustomerFormDialog({
  customer,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  onCreated,
  allowOpeningBalance = false,
}: {
  customer?: Customer;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (customer: { id: number; name: string; phone: string | null; credit_balance?: number }) => void;
  /** New customers only: shows the "old udhaar / opening balance" section (roles allowed by canSetOpeningBalance). */
  allowOpeningBalance?: boolean;
}) {
  const t = useTranslations("Customers");
  const tp = useTranslations("CustomersPlus");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const action = customer
    ? updateCustomer.bind(null, customer.id)
    : createCustomer;
  const [state, formAction, pending] = useActionState(action, initialState);

  // The udhaar a customer already owes from before RxSync, entered right in "Add customer" (store owners asked for it
  // there: it used to sit behind a "Next" step they missed, and Billing's quick-add didn't offer it at all). Optional:
  // left empty, the customer is saved with no balance. The date and note appear only once an amount is typed.
  const showOpening = allowOpeningBalance && !customer;
  const [openingAmount, setOpeningAmount] = useState("");
  const hasOpening = Number(openingAmount) > 0;
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setOpeningAmount("");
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

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[90dvh] w-[95vw] sm:max-w-xl p-0 gap-0 overflow-hidden">
        <form
          key={open ? `open-${customer ? JSON.stringify(customer) : "new"}` : "closed"}
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{customer ? t("editTitle") : t("addTitle")}</DialogTitle>
              <DialogDescription>{t("formDescription")}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">{t("name")}</Label>
              <Input id="name" name="name" defaultValue={customer?.name} required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="phone">{t("phone")}</Label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  maxLength={10}
                  defaultValue={customer?.phone ?? ""}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="area">{t("area")}</Label>
                <Input
                  id="area"
                  name="area"
                  placeholder={t("areaPlaceholder")}
                  defaultValue={customer?.area ?? ""}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="address">{t("address")}</Label>
              <Input
                id="address"
                name="address"
                autoComplete="street-address"
                defaultValue={customer?.address ?? ""}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="gstNumber">{t("gstNumber")}</Label>
                <Input
                  id="gstNumber"
                  name="gstNumber"
                  maxLength={20}
                  placeholder={t("gstNumberPlaceholder")}
                  defaultValue={customer?.gst_number ?? ""}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="fssaiNumber">{t("fssaiNumber")}</Label>
                <Input
                  id="fssaiNumber"
                  name="fssaiNumber"
                  maxLength={20}
                  placeholder={t("fssaiNumberPlaceholder")}
                  defaultValue={customer?.fssai_number ?? ""}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="drugLicenseNo">{t("drugLicenseNo")}</Label>
              <Input
                id="drugLicenseNo"
                name="drugLicenseNo"
                maxLength={120}
                placeholder={t("drugLicenseNoPlaceholder")}
                defaultValue={customer?.drug_license_no ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="creditLimit">{t("creditLimit")}</Label>
              <Input
                id="creditLimit"
                name="creditLimit"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder={t("creditLimitPlaceholder")}
                defaultValue={customer?.credit_limit ?? ""}
              />
              <p className="text-xs text-muted-foreground">{t("creditLimitHint")}</p>
            </div>

            {showOpening ? (
              <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3 sm:p-4">
                <div>
                  <p className="text-sm font-medium">{t("openingDialogTitle")}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t("openingHint")}</p>
                </div>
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
                    value={openingAmount}
                    onChange={(e) => setOpeningAmount(e.target.value)}
                    className="bg-card"
                  />
                </div>
                {/* Kept mounted (only hidden) so the chosen side survives clearing and retyping the amount. */}
                <fieldset className={hasOpening ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "hidden"}>
                  <legend className="sr-only">{t("openingTypeLabel")}</legend>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:font-medium">
                    <input type="radio" name="openingType" value="owes" defaultChecked className="accent-[var(--primary)]" />
                    {t("openingOwes")}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:font-medium">
                    <input type="radio" name="openingType" value="advance" className="accent-[var(--primary)]" />
                    {t("openingAdvance")}
                  </label>
                </fieldset>
                {hasOpening ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="openingAsOf">{t("openingAsOf")}</Label>
                      <Input id="openingAsOf" name="openingAsOf" type="date" max={today} className="bg-card" />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="openingNote">{t("openingNote")}</Label>
                      <Input id="openingNote" name="openingNote" maxLength={200} placeholder={t("openingNotePlaceholder")} className="bg-card" />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
              <p className="text-sm font-medium">{tp("healthProfile")}</p>
              <div className="flex flex-col gap-2">
                <Label htmlFor="allergies">{tp("allergies")}</Label>
                <Input
                  id="allergies"
                  name="allergies"
                  maxLength={500}
                  placeholder={tp("allergiesPlaceholder")}
                  defaultValue={customer?.allergies ?? ""}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="conditions">{tp("conditions")}</Label>
                <Input
                  id="conditions"
                  name="conditions"
                  maxLength={500}
                  placeholder={tp("conditionsPlaceholder")}
                  defaultValue={customer?.conditions ?? ""}
                />
              </div>
              <div className="flex flex-col gap-2 sm:max-w-[14rem]">
                <Label htmlFor="dateOfBirth">{tp("dateOfBirth")}</Label>
                <Input id="dateOfBirth" name="dateOfBirth" type="date" min="1900-01-01" max={today} defaultValue={customer?.date_of_birth ?? ""} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="profileNotes">{tp("profileNotes")}</Label>
                <Textarea id="profileNotes" name="profileNotes" rows={2} maxLength={1000} defaultValue={customer?.profile_notes ?? ""} />
              </div>
            </div>

            {state.error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(errorKeys[state.error] ?? "errorSaveFailed")}
              </p>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => changeOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={pending} className="w-full sm:w-auto cursor-pointer" loading={pending}>
              {pending ? tCommon("loading") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
