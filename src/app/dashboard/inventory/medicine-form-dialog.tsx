"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Sparkles, ScanLine, Search, Pill } from "lucide-react";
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
  searchMasterCatalog,
  type MedicineFormState,
  type MasterCatalogSuggestion,
} from "@/lib/actions/medicines";
import { lookupBarcode } from "@/lib/barcode-lookup";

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

  const [barcodeVal, setBarcodeVal] = useState(medicine?.barcode ?? "");
  const [nameVal, setNameVal] = useState(medicine?.name ?? "");
  const [genericNameVal, setGenericNameVal] = useState(medicine?.generic_name ?? "");
  const [companyVal, setCompanyVal] = useState(medicine?.company ?? "");
  const [categoryVal, setCategoryVal] = useState(medicine?.category ?? "");
  const [hsnCodeVal, setHsnCodeVal] = useState(medicine?.hsn_code ?? "");
  const [gstPercentVal, setGstPercentVal] = useState(String(medicine?.gst_percent ?? 5));
  const [packSizeVal, setPackSizeVal] = useState(String(medicine?.pack_size ?? 1));
  const [unitLabelVal, setUnitLabelVal] = useState(medicine?.unit_label ?? "unit");
  const [isLookingUp, setIsLookingUp] = useState(false);

  // Master Catalog auto-suggestions
  const [suggestions, setSuggestions] = useState<MasterCatalogSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestIdRef = useRef(0);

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

  const handleNameChange = (val: string) => {
    setNameVal(val);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (medicine || val.trim().length < 2) {
      setShowSuggestions(false);
      return;
    }

    // Debounced (a naive per-keystroke call was firing a full server round-trip —
    // DB query + a real external API call on the RxNav fallback — on every single
    // character typed) and guarded against out-of-order responses: a slow response
    // for an earlier, shorter query could otherwise arrive after a later one and
    // overwrite the suggestion list with stale results.
    searchDebounceRef.current = setTimeout(async () => {
      const requestId = ++searchRequestIdRef.current;
      const results = await searchMasterCatalog(val);
      if (requestId !== searchRequestIdRef.current) return;
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    }, 300);
  };

  const handleSelectSuggestion = (s: MasterCatalogSuggestion) => {
    setNameVal(s.name);
    if (s.genericName) setGenericNameVal(s.genericName);
    if (s.company) setCompanyVal(s.company);
    if (s.category) setCategoryVal(s.category);
    if (s.hsnCode) setHsnCodeVal(s.hsnCode);
    if (s.gstPercent) setGstPercentVal(String(s.gstPercent));
    if (s.packSize) setPackSizeVal(String(s.packSize));
    if (s.unitLabel) setUnitLabelVal(s.unitLabel);
    if (s.barcode && !barcodeVal) setBarcodeVal(s.barcode);

    setShowSuggestions(false);
    toast.success(`✨ Auto-filled ${s.name} from Master Catalog!`);
  };

  const handleBarcodeAutoFill = async () => {
    if (!barcodeVal.trim()) {
      toast.error(t("barcodeAutoFillEnterFirst"));
      return;
    }
    setIsLookingUp(true);
    const res = await lookupBarcode(barcodeVal);
    setIsLookingUp(false);
    if (res.found && (res.name || res.company)) {
      if (res.name && !nameVal.trim()) setNameVal(res.name);
      if (res.company && !companyVal.trim()) setCompanyVal(res.company);
      toast.success(t("barcodeAutoFillSuccess", { name: res.name || t("barcodeAutoFillGenericProduct") }));
    } else {
      toast.error(t("barcodeAutoFillNotFound"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[90vh] w-[95vw] sm:max-w-2xl md:max-w-3xl p-0 gap-0 overflow-hidden">
        <form
          key={open ? `open-${medicine ? JSON.stringify(medicine) : "new"}` : "closed"}
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{medicine ? t("editTitle") : t("addTitle")}</DialogTitle>
              <DialogDescription>{t("formDescription")}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2 relative">
              <Label htmlFor="name">{t("name")}</Label>
              <Input
                id="name"
                name="name"
                value={nameVal}
                onChange={(e) => handleNameChange(e.target.value)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                autoComplete="off"
                required
              />

              {showSuggestions && suggestions.length > 0 ? (
                <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg animate-in fade-in-50">
                  <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-primary" />
                    Master Catalog Auto-Suggestions
                  </div>
                  {suggestions.map((s, idx) => (
                    <button
                      key={`${s.name}-${idx}`}
                      type="button"
                      onMouseDown={() => handleSelectSuggestion(s)}
                      className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">{s.name}</span>
                        {s.gstPercent !== null ? (
                          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">GST {s.gstPercent}%</span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{s.company || "Unknown Brand"}</span>
                        {s.genericName ? <span>· {s.genericName}</span> : null}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="genericName">{t("genericName")}</Label>
                <Input
                  id="genericName"
                  name="genericName"
                  value={genericNameVal}
                  onChange={(e) => setGenericNameVal(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="company">{t("company")}</Label>
                <Input
                  id="company"
                  name="company"
                  value={companyVal}
                  onChange={(e) => setCompanyVal(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="category">{t("category")}</Label>
                <Input
                  id="category"
                  name="category"
                  value={categoryVal}
                  onChange={(e) => setCategoryVal(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="barcode">{t("barcode")}</Label>
                  <button
                    type="button"
                    onClick={handleBarcodeAutoFill}
                    disabled={isLookingUp || !barcodeVal.trim()}
                    className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline disabled:opacity-50 cursor-pointer"
                    title="Scan barcode & auto-fetch product details"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{isLookingUp ? t("barcodeAutoFillFetching") : t("barcodeAutoFillButton")}</span>
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="barcode"
                    name="barcode"
                    autoComplete="off"
                    inputMode="numeric"
                    value={barcodeVal}
                    onChange={(e) => setBarcodeVal(e.target.value)}
                    placeholder={t("barcodePlaceholder")}
                    className="pr-8"
                  />
                  <ScanLine className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="hsnCode">{t("hsnCode")}</Label>
                <Input
                  id="hsnCode"
                  name="hsnCode"
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={hsnCodeVal}
                  onChange={(e) => setHsnCodeVal(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="gstPercent">{t("gstPercent")}</Label>
                <Select
                  name="gstPercent"
                  value={gstPercentVal}
                  onValueChange={(val: string | null) => setGstPercentVal(val ?? "5")}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="packSize">{t("packSize")}</Label>
                <Input
                  id="packSize"
                  name="packSize"
                  type="number"
                  step="1"
                  min="1"
                  value={packSizeVal}
                  onChange={(e) => setPackSizeVal(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="unitLabel">{t("unitLabel")}</Label>
                <Input
                  id="unitLabel"
                  name="unitLabel"
                  placeholder={t("unitLabelPlaceholder")}
                  value={unitLabelVal}
                  onChange={(e) => setUnitLabelVal(e.target.value)}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

            <label htmlFor="prescriptionRequired" className="flex items-center gap-2 text-sm pt-1">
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
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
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
