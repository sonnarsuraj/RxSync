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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createMedicine,
  updateMedicine,
  type MedicineFormState,
} from "@/lib/actions/medicines";

// The only GST slabs that apply to medical products under the current
// (post 22-Sept-2025) GST rate card — a free-number field let real typos
// like 10%/12% (the old, now-abolished slab) into the catalog.
export const GST_SLABS = ["0", "5", "18"] as const;

type Medicine = {
  id: number;
  name: string;
  generic_name: string | null;
  company: string | null;
  category: string | null;
  hsn_code: string | null;
  gst_percent: number;
  pack_size: number;
  unit_label: string;
  secondary_pack_size: number | null;
  secondary_unit_label: string | null;
  selling_price: number;
  barcode: string | null;
  reorder_level: number;
  prescription_required: boolean;
};

const initialState: MedicineFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  duplicateBarcode: "errorDuplicateBarcode",
  duplicateName: "errorDuplicateName",
  saveFailed: "errorSaveFailed",
};

export function MedicineFormDialog({
  medicine,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  onCreated,
}: {
  medicine?: Medicine;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (medicine: { id: number; name: string; unit_label: string; gst_percent: number }) => void;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const action = medicine
    ? updateMedicine.bind(null, medicine.id)
    : createMedicine;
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
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form
          // Keying on id alone lets a mid-mount `medicine` field-value change
          // (e.g. a server revalidation while this stays open) leave stale
          // defaultValue props on already-mounted uncontrolled Inputs, which
          // Base UI warns about — key on a full snapshot instead.
          key={open ? `open-${medicine ? JSON.stringify(medicine) : "new"}` : "closed"}
          action={formAction}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{medicine ? t("editTitle") : t("addTitle")}</DialogTitle>
            <DialogDescription>{t("formDescription")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="name">{t("name")}</Label>
            <Input id="name" name="name" defaultValue={medicine?.name ?? ""} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="genericName">{t("genericName")}</Label>
              <Input
                id="genericName"
                name="genericName"
                defaultValue={medicine?.generic_name ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="company">{t("company")}</Label>
              <Input id="company" name="company" defaultValue={medicine?.company ?? ""} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="category">{t("category")}</Label>
              <Input
                id="category"
                name="category"
                defaultValue={medicine?.category ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="barcode">{t("barcode")}</Label>
              <Input
                id="barcode"
                name="barcode"
                autoComplete="off"
                inputMode="numeric"
                defaultValue={medicine?.barcode ?? ""}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="hsnCode">{t("hsnCode")}</Label>
              <Input
                id="hsnCode"
                name="hsnCode"
                autoComplete="off"
                autoCapitalize="characters"
                defaultValue={medicine?.hsn_code ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstPercent">{t("gstPercent")}</Label>
              <Select
                name="gstPercent"
                defaultValue={String(state.fields?.gstPercent ?? medicine?.gst_percent ?? 5)}
              >
                <SelectTrigger id="gstPercent">
                  <SelectValue placeholder={t("gstPercent")}>
                    {(value: string | null) =>
                      value ? t(`gstOption${value}`) : t("gstPercent")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {GST_SLABS.map((slab) => (
                    <SelectItem key={slab} value={slab}>
                      {t(`gstOption${slab}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sellingPrice">{t("sellingPrice")}</Label>
              <Input
                id="sellingPrice"
                name="sellingPrice"
                type="number"
                step="0.01"
                min="0"
                defaultValue={medicine?.selling_price ?? ""}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="packSize">{t("packSize")}</Label>
              <Input
                id="packSize"
                name="packSize"
                type="number"
                step="1"
                min="1"
                defaultValue={medicine?.pack_size ?? 1}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="unitLabel">{t("unitLabel")}</Label>
              <Input
                id="unitLabel"
                name="unitLabel"
                placeholder={t("unitLabelPlaceholder")}
                defaultValue={medicine?.unit_label ?? ""}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="reorderLevel">{t("reorderLevel")}</Label>
              <Input
                id="reorderLevel"
                name="reorderLevel"
                type="number"
                step="1"
                min="0"
                defaultValue={medicine?.reorder_level ?? 0}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="secondaryPackSize">{t("secondaryPackSize")}</Label>
              <Input
                id="secondaryPackSize"
                name="secondaryPackSize"
                type="number"
                step="1"
                min="0"
                placeholder={t("secondaryPackSizePlaceholder")}
                defaultValue={medicine?.secondary_pack_size ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="secondaryUnitLabel">{t("secondaryUnitLabel")}</Label>
              <Input
                id="secondaryUnitLabel"
                name="secondaryUnitLabel"
                placeholder={t("secondaryUnitLabelPlaceholder")}
                defaultValue={medicine?.secondary_unit_label ?? ""}
              />
            </div>
          </div>

          <label htmlFor="prescriptionRequired" className="flex items-center gap-2 text-sm">
            <input
              id="prescriptionRequired"
              type="checkbox"
              name="prescriptionRequired"
              defaultChecked={medicine?.prescription_required ?? false}
              className="h-4 w-4 rounded border-input"
            />
            {t("prescriptionRequired")}
          </label>

          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorSaveFailed")}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? tCommon("loading") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
