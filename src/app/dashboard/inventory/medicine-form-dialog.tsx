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
import { ScanLine, Search, Loader2 } from "lucide-react";
import { BarcodeScanner } from "@/components/barcode-scanner";
import {
  createMedicine,
  updateMedicine,
  type MedicineFormState,
} from "@/lib/actions/medicines";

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
  selling_price: number;
  barcode: string | null;
  reorder_level: number;
  prescription_required: boolean;
};

const initialState: MedicineFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  duplicateBarcode: "errorDuplicateBarcode",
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
  onCreated?: (medicine: { id: number; name: string; unit_label: string }) => void;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isFetchingBarcode, setIsFetchingBarcode] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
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

  const handleScanResult = async (barcode: string) => {
    if (!barcode.trim()) return;
    if (formRef.current) {
      const barcodeInput = formRef.current.elements.namedItem("barcode") as HTMLInputElement;
      if (barcodeInput && barcodeInput.value !== barcode) {
        barcodeInput.value = barcode;
      }
      
      setIsFetchingBarcode(true);
      try {
        const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${barcode}`);
        if (!res.ok) return;
        const data = await res.json();
        
        if (data.items && data.items.length > 0) {
          const item = data.items[0];
          const nameInput = formRef.current.elements.namedItem("name") as HTMLInputElement;
          const companyInput = formRef.current.elements.namedItem("company") as HTMLInputElement;
          
          if (nameInput && item.title) nameInput.value = item.title;
          if (companyInput && item.brand) companyInput.value = item.brand;
        }
      } catch (e) {
        console.error("Failed to fetch product details:", e);
      } finally {
        setIsFetchingBarcode(false);
      }
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form ref={formRef} key={open ? `open-${medicine?.id ?? "new"}` : "closed"} action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>{medicine ? t("editTitle") : t("addTitle")}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setScannerOpen(true)} className="gap-2 shrink-0">
                <ScanLine className="h-4 w-4" />
                Scan Barcode
              </Button>
            </DialogTitle>
            <DialogDescription>{t("formDescription")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="name">{t("name")}</Label>
            <Input id="name" name="name" defaultValue={state.fields?.name ?? medicine?.name} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="genericName">{t("genericName")}</Label>
              <Input
                id="genericName"
                name="genericName"
                defaultValue={state.fields?.genericName ?? medicine?.generic_name ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="company">{t("company")}</Label>
              <Input id="company" name="company" defaultValue={state.fields?.company ?? medicine?.company ?? ""} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="category">{t("category")}</Label>
              <Input
                id="category"
                name="category"
                defaultValue={state.fields?.category ?? medicine?.category ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="barcode">{t("barcode")}</Label>
              <div className="flex gap-2">
                <Input
                  id="barcode"
                  name="barcode"
                  autoComplete="off"
                  inputMode="numeric"
                  defaultValue={state.fields?.barcode ?? medicine?.barcode ?? ""}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleScanResult(e.currentTarget.value);
                    }
                  }}
                />
                <Button 
                  type="button" 
                  variant="secondary" 
                  size="icon"
                  disabled={isFetchingBarcode}
                  className="shrink-0"
                  onClick={() => {
                    if (formRef.current) {
                      const val = (formRef.current.elements.namedItem("barcode") as HTMLInputElement).value;
                      handleScanResult(val);
                    }
                  }}
                >
                  {isFetchingBarcode ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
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
                defaultValue={state.fields?.hsnCode ?? medicine?.hsn_code ?? ""}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstPercent">{t("gstPercent")}</Label>
              <Input
                id="gstPercent"
                name="gstPercent"
                type="number"
                step="0.01"
                min="0"
                max="100"
                defaultValue={state.fields?.gstPercent ?? medicine?.gst_percent ?? 0}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sellingPrice">{t("sellingPrice")}</Label>
              <Input
                id="sellingPrice"
                name="sellingPrice"
                type="number"
                step="0.01"
                min="0"
                defaultValue={state.fields?.sellingPrice ?? medicine?.selling_price ?? ""}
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
                defaultValue={state.fields?.packSize ?? medicine?.pack_size ?? 1}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="unitLabel">{t("unitLabel")}</Label>
              <Input
                id="unitLabel"
                name="unitLabel"
                placeholder={t("unitLabelPlaceholder")}
                defaultValue={state.fields?.unitLabel ?? medicine?.unit_label ?? ""}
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
                defaultValue={state.fields?.reorderLevel ?? medicine?.reorder_level ?? 0}
                required
              />
            </div>
          </div>

          <label htmlFor="prescriptionRequired" className="flex items-center gap-2 text-sm">
            <input
              id="prescriptionRequired"
              type="checkbox"
              name="prescriptionRequired"
              defaultChecked={state.fields ? state.fields.prescriptionRequired === "on" : (medicine?.prescription_required ?? false)}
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
    <BarcodeScanner 
      open={scannerOpen}
      onOpenChange={setScannerOpen}
      onScanResult={handleScanResult}
    />
    </>
  );
}
