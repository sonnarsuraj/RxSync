"use client";

import { useActionState, useEffect, useRef, useState } from "react";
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
};

const initialState: CustomerFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  invalidPhone: "errorInvalidPhone",
  saveFailed: "errorSaveFailed",
  duplicateCustomer: "errorDuplicateCustomer",
};

export function CustomerFormDialog({
  customer,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  onCreated,
}: {
  customer?: Customer;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (customer: { id: number; name: string; phone: string | null }) => void;
}) {
  const t = useTranslations("Customers");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const action = customer
    ? updateCustomer.bind(null, customer.id)
    : createCustomer;
  const [state, formAction, pending] = useActionState(action, initialState);

  useAutoClose(state, () => setOpen(false));

  const prevStateRef = useRef(state);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success && typeof state.success === "object") {
        onCreated?.(state.success);
      }
    }
  }, [state, onCreated]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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

            {state.error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(errorKeys[state.error] ?? "errorSaveFailed")}
              </p>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setOpen(false)}>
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
