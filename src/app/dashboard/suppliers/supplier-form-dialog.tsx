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
};

export function SupplierFormDialog({
  supplier,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  onCreated,
}: {
  supplier?: Supplier;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (supplier: { id: number; name: string }) => void;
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
          key={open ? `open-${supplier ? JSON.stringify(supplier) : "new"}` : "closed"}
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{supplier ? t("editTitle") : t("addTitle")}</DialogTitle>
              <DialogDescription>{t("formDescription")}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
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

            {state.error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(errorKeys[state.error] ?? "errorSaveFailed")}
              </p>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={pending} loading={pending}>
              {pending ? tCommon("loading") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
