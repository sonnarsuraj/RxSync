"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CompanyInput, invalidateStoreCompaniesCache } from "@/components/company-input";
import { toast } from "sonner";
import { Sparkles, ScanLine, Pill, Loader2, Tag, Package, ShieldAlert } from "lucide-react";
import { useAutoClose } from "@/hooks/use-auto-close";
import { useIsMobileDevice } from "@/hooks/use-is-mobile-device";
import { BarcodeScannerDialog } from "@/components/barcode-scanner-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { canonicalBarcode } from "@/lib/barcode-match";
import { suggestGstRate } from "@/lib/gst-suggest";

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
  rack_location?: string | null;
  reorder_level: number;
  prescription_required: boolean;
  drug_schedule?: string | null;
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
  initialBarcode,
  initialName,
}: {
  medicine?: Medicine;
  /** Prefills (and auto-looks-up) the barcode when adding a new medicine, e.g. from an unrecognised scan. */
  initialBarcode?: string;
  /** Prefills the name, e.g. when adding the medicine a billing search could not find. */
  initialName?: string;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (medicine: { id: number; name: string; unit_label: string; gst_percent: number }) => void;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const isMobile = useIsMobileDevice();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;

  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcodeVal, setBarcodeVal] = useState(medicine?.barcode ?? "");
  const [rackVal, setRackVal] = useState(medicine?.rack_location ?? "");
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
      // A saved medicine may carry a company new to the store: the next company field should suggest it.
      if (state.success) invalidateStoreCompaniesCache();
      if (state.success && typeof state.success === "object") {
        onCreated?.(state.success);
      }
    }
  }, [state, onCreated]);

  // These fields are lifted out of the form (needed for the Master Catalog
  // suggestions/barcode auto-fill to write into them), so the form's own
  // key-based remount below doesn't reset them — without this, reopening
  // "Add Medicine" for a different product after a successful save left
  // the previous product's name/company/GST%/pack-size/barcode still
  // showing, silently carried into whatever gets saved next. Reset on
  // *open* (same pattern as stock-adjustment-dialog.tsx), not on close —
  // covers every way the dialog can end (save, cancel, Escape) in one place.
  useEffect(() => {
    if (!open) return;
    // Deferred past a microtask boundary, not called synchronously in the
    // effect body — same react-hooks/set-state-in-effect fix already
    // established elsewhere in this codebase for this exact pattern.
    queueMicrotask(() => {
      setBarcodeVal(medicine?.barcode ?? initialBarcode ?? "");
      setRackVal(medicine?.rack_location ?? "");
      setNameVal(medicine?.name ?? initialName ?? "");
      // Opened with a name already typed (e.g. from a billing search that found nothing): show the catalog matches right
      // away, instead of waiting for a keystroke that may never come.
      if (!medicine && initialName && initialName.trim().length >= 2) {
        const requestId = ++searchRequestIdRef.current;
        void searchMasterCatalog(initialName).then((results) => {
          if (requestId !== searchRequestIdRef.current) return;
          setSuggestions(results);
          setShowSuggestions(results.length > 0);
        });
      }
      setGenericNameVal(medicine?.generic_name ?? "");
      setCompanyVal(medicine?.company ?? "");
      setCategoryVal(medicine?.category ?? "");
      setHsnCodeVal(medicine?.hsn_code ?? "");
      setGstPercentVal(String(medicine?.gst_percent ?? 5));
      setPackSizeVal(String(medicine?.pack_size ?? 1));
      setUnitLabelVal(medicine?.unit_label ?? "unit");
      setShowSuggestions(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, medicine?.id]);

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
    if (s.company && !s.isGeneric) setCompanyVal(s.company);
    if (s.category) setCategoryVal(s.category);
    if (s.hsnCode) setHsnCodeVal(s.hsnCode);
    if (s.gstPercent !== null && s.gstPercent !== undefined) setGstPercentVal(String(s.gstPercent));
    if (s.packSize) setPackSizeVal(String(s.packSize));
    if (s.unitLabel) setUnitLabelVal(s.unitLabel);
    if (s.barcode && !barcodeVal) setBarcodeVal(s.barcode);

    setShowSuggestions(false);
    toast.success(`✨ Auto-filled ${s.name} from Master Catalog!`);
  };

  const handleBarcodeAutoFill = async (codeOverride?: string) => {
    const code = (codeOverride ?? barcodeVal).trim();
    if (!code) {
      toast.error(t("barcodeAutoFillEmptyError"));
      return;
    }
    // A GS1 DataMatrix scan arrives as a long element string; the medicine should be
    // stored under its GTIN so a plain box barcode scan later matches it.
    const canonical = canonicalBarcode(code);
    if (canonical !== code) setBarcodeVal(canonical);
    setIsLookingUp(true);
    const res = await lookupBarcode(code);
    setIsLookingUp(false);
    if (res.found && (res.name || res.company)) {
      if (res.name && !nameVal.trim()) setNameVal(res.name);
      if (res.company && !companyVal.trim()) setCompanyVal(res.company);
      toast.success(t("barcodeAutoFillSuccess", { name: res.name || t("barcodeAutoFillGenericProduct") }));
    } else {
      toast.error(t("barcodeAutoFillNotFound"));
    }
  };

  // Opened from an unrecognised scan: look the barcode up right away so name/company
  // are prefilled. Queued after the reset effect's microtask so it fills a clean form.
  useEffect(() => {
    if (!open || medicine || !initialBarcode) return;
    queueMicrotask(() => void handleBarcodeAutoFill(initialBarcode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBarcode]);

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[92dvh] w-[95vw] sm:max-w-2xl md:max-w-3xl p-0 gap-0 overflow-hidden border-border shadow-2xl rounded-2xl">
        <form
          key={open ? `open-${medicine ? JSON.stringify(medicine) : "new"}` : "closed"}
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden bg-background"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 sm:px-6 py-4 border-b border-border bg-card shrink-0 pr-12">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Pill className="h-5 w-5" />
              </div>
              <DialogHeader className="text-left">
                <DialogTitle className="text-lg font-bold">{medicine ? t("editTitle") : t("addTitle")}</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">{t("formDescription")}</DialogDescription>
              </DialogHeader>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Section 1: Product Identification */}
            <div className="rounded-xl border border-border/80 bg-card/60 p-4 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 pb-1 border-b border-border/50 text-xs font-bold uppercase tracking-wider text-primary">
                <Pill className="h-3.5 w-3.5" />
                <span>Basic Medicine Details</span>
              </div>

              <div className="flex flex-col gap-1.5 relative">
                <Label htmlFor="name" className="text-xs font-semibold text-foreground">
                  {t("name")} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  name="name"
                  value={nameVal}
                  onChange={(e) => handleNameChange(e.target.value)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                  onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                  placeholder="e.g. Dolo 650mg Tablet"
                  autoComplete="off"
                  required
                  className="h-10 bg-background border-input text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary/30"
                />

                {showSuggestions && suggestions.length > 0 ? (
                  <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-xl animate-in fade-in-50">
                    <div className="px-2 py-1 text-[0.6875rem] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-primary" />
                      Master Catalog Auto-Suggestions
                    </div>
                    {suggestions.map((s, idx) => (
                      <button
                        key={`${s.name}-${idx}`}
                        type="button"
                        onMouseDown={() => handleSelectSuggestion(s)}
                        className="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-accent cursor-pointer"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">
                            {s.name}
                            {s.isGeneric ? (
                              <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[0.625rem] font-semibold text-muted-foreground">{t("genericTag")}</span>
                            ) : null}
                            {s.isCommunity ? (
                              <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[0.625rem] font-semibold text-muted-foreground">{t("communityTag")}</span>
                            ) : null}
                          </span>
                          {s.gstPercent !== null ? (
                            <span className="text-[0.625rem] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">GST {s.gstPercent}%</span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-[0.6875rem] text-muted-foreground">
                          <span>{s.company || "Unknown Brand"}</span>
                          {s.genericName ? <span>· {s.genericName}</span> : null}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="genericName" className="text-xs font-semibold text-foreground">{t("genericName")}</Label>
                  <Input
                    id="genericName"
                    name="genericName"
                    value={genericNameVal}
                    placeholder="e.g. Paracetamol"
                    onChange={(e) => setGenericNameVal(e.target.value)}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="company" className="text-xs font-semibold text-foreground">{t("company")}</Label>
                  <CompanyInput
                    id="company"
                    name="company"
                    value={companyVal}
                    placeholder="e.g. Micro Labs Ltd"
                    onChange={setCompanyVal}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="category" className="text-xs font-semibold text-foreground">{t("category")}</Label>
                  <Input
                    id="category"
                    name="category"
                    value={categoryVal}
                    placeholder="e.g. Analgesic / Antipyretic"
                    onChange={(e) => setCategoryVal(e.target.value)}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="rackLocation" className="text-xs font-semibold text-foreground">{t("rackLocation")}</Label>
                  <Input
                    id="rackLocation"
                    name="rackLocation"
                    autoComplete="off"
                    maxLength={40}
                    value={rackVal}
                    onChange={(e) => setRackVal(e.target.value)}
                    placeholder={t("rackLocationPlaceholder")}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="barcode" className="text-xs font-semibold text-foreground">{t("barcode")}</Label>
                    <button
                      type="button"
                      onClick={() => handleBarcodeAutoFill()}
                      disabled={isLookingUp || !barcodeVal.trim()}
                      className="flex items-center gap-1 text-[0.6875rem] font-semibold text-primary hover:underline disabled:opacity-50 cursor-pointer"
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
                      className="h-10 bg-background border-input pr-8 text-sm font-mono"
                    />
                    {isLookingUp ? (
                      <Loader2 className="absolute right-2.5 top-3 h-4 w-4 animate-spin text-primary pointer-events-none" />
                    ) : isMobile ? (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        title={t("scanBarcode")}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      >
                        <ScanLine className="h-4 w-4" />
                      </button>
                    ) : (
                      <ScanLine className="absolute right-2.5 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Pricing & Tax */}
            <div className="rounded-xl border border-border/80 bg-card/60 p-4 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 pb-1 border-b border-border/50 text-xs font-bold uppercase tracking-wider text-primary">
                <Tag className="h-3.5 w-3.5" />
                <span>Pricing & Tax Slabs</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="hsnCode" className="text-xs font-semibold text-foreground">{t("hsnCode")}</Label>
                  <Input
                    id="hsnCode"
                    name="hsnCode"
                    autoComplete="off"
                    autoCapitalize="characters"
                    placeholder="e.g. 30049060"
                    value={hsnCodeVal}
                    onChange={(e) => setHsnCodeVal(e.target.value)}
                    className="h-10 bg-background border-input text-sm font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="gstPercent" className="text-xs font-semibold text-foreground">{t("gstPercent")}</Label>
                  <Select
                    name="gstPercent"
                    value={gstPercentVal}
                    onValueChange={(val: string | null) => setGstPercentVal(val ?? "5")}
                  >
                    <SelectTrigger id="gstPercent" className="h-10 bg-background border-input text-sm">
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
                  {gstPercentVal === "0" && suggestGstRate(hsnCodeVal) ? (
                    <p className="text-[11px] font-medium text-warning">{t("gstZeroHint")}</p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="sellingPrice" className="text-xs font-semibold text-foreground">
                    {t("sellingPrice")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="sellingPrice"
                    name="sellingPrice"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    defaultValue={medicine?.selling_price ?? ""}
                    required
                    className="h-10 bg-background border-input text-sm font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Stock Units & Packaging */}
            <div className="rounded-xl border border-border/80 bg-card/60 p-4 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 pb-1 border-b border-border/50 text-xs font-bold uppercase tracking-wider text-primary">
                <Package className="h-3.5 w-3.5" />
                <span>Packaging & Inventory Units</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="packSize" className="text-xs font-semibold text-foreground">
                    {t("packSize")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="packSize"
                    name="packSize"
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="1"
                    value={packSizeVal}
                    onChange={(e) => setPackSizeVal(e.target.value)}
                    required
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="unitLabel" className="text-xs font-semibold text-foreground">
                    {t("unitLabel")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="unitLabel"
                    name="unitLabel"
                    placeholder={t("unitLabelPlaceholder")}
                    value={unitLabelVal}
                    onChange={(e) => setUnitLabelVal(e.target.value)}
                    required
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="reorderLevel" className="text-xs font-semibold text-foreground">
                    {t("reorderLevel")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="reorderLevel"
                    name="reorderLevel"
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="0"
                    defaultValue={medicine?.reorder_level ?? 0}
                    required
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="secondaryPackSize" className="text-xs font-semibold text-foreground">{t("secondaryPackSize")}</Label>
                  <Input
                    id="secondaryPackSize"
                    name="secondaryPackSize"
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="0"
                    placeholder={t("secondaryPackSizePlaceholder")}
                    defaultValue={medicine?.secondary_pack_size ?? ""}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="secondaryUnitLabel" className="text-xs font-semibold text-foreground">{t("secondaryUnitLabel")}</Label>
                  <Input
                    id="secondaryUnitLabel"
                    name="secondaryUnitLabel"
                    placeholder={t("secondaryUnitLabelPlaceholder")}
                    defaultValue={medicine?.secondary_unit_label ?? ""}
                    className="h-10 bg-background border-input text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Prescription Compliance Toggle */}
            <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <ShieldAlert className="h-5 w-5 text-warning shrink-0" />
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-foreground">{t("prescriptionRequired")}</span>
                  <span className="text-[0.6875rem] text-muted-foreground">Requires prescription doctor details at POS checkout (Schedule H/H1/X)</span>
                </div>
              </div>
              <input
                id="prescriptionRequired"
                type="checkbox"
                name="prescriptionRequired"
                defaultChecked={medicine?.prescription_required ?? false}
                className="h-5 w-5 rounded border-input text-primary focus:ring-primary/40 cursor-pointer shrink-0"
              />
            </div>

            {/* Drug schedule (feeds the Compliance registers) */}
            <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex flex-col">
                <Label htmlFor="drugSchedule" className="text-xs font-bold text-foreground">{t("drugSchedule")}</Label>
                <span className="text-[0.6875rem] text-muted-foreground">{t("drugScheduleHint")}</span>
              </div>
              <select
                id="drugSchedule"
                name="drugSchedule"
                defaultValue={medicine?.drug_schedule ?? ""}
                className="h-10 min-w-[7rem] rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">{t("drugScheduleNone")}</option>
                <option value="H">Schedule H</option>
                <option value="H1">Schedule H1</option>
                <option value="X">Schedule X</option>
                <option value="NDPS">NDPS</option>
              </select>
            </div>

            {state.error ? (
              <p className="text-sm text-destructive font-medium" role="alert">
                {t(errorKeys[state.error] ?? "errorSaveFailed")}
              </p>
            ) : null}
          </div>

          {/* Fixed Footer */}
          <div className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-2.5">
            <Button type="button" variant="outline" className="h-10 px-5 w-full sm:w-auto" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={pending} className="h-10 px-6 font-semibold w-full sm:w-auto cursor-pointer" loading={pending}>
              {pending ? tCommon("loading") : tCommon("save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>

    <BarcodeScannerDialog
      open={scannerOpen}
      onOpenChange={setScannerOpen}
      onScan={(code) => {
        setBarcodeVal(code);
        handleBarcodeAutoFill(code);
      }}
      title={t("scanBarcode")}
      hint={t("scanBarcodeDescription")}
      permissionDeniedMessage={t("cameraPermissionDenied")}
      unavailableMessage={t("cameraUnavailable")}
      insecureContextMessage={t("cameraRequiresHttps")}
    />
    </>
  );
}
