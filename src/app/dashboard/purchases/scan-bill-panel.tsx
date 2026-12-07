"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileText, Loader2, Plus, Sparkles, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  analyzeExtractedBill,
  defaultOtcBatchNo,
  defaultOtcExpiry,
  type AnalyzedBill,
  type ExtractedBill,
  type KnownMedicine,
  type KnownSupplier,
} from "@/lib/purchase-bill-scan";
import { checkDuplicatePurchaseInvoice } from "@/lib/actions/purchases";
import { cn, formatCurrency } from "@/lib/utils";

export type PendingNewSupplier = {
  name: string;
  gstNo: string | null;
  phone: string | null;
  address: string | null;
};

export type AppliedScannedBill = {
  matchedSupplierId: number | null;
  saveGstinToExisting: string | null;
  pendingNewSupplier: PendingNewSupplier | null;
  invoiceNumber: string;
  purchaseDate: string;
  isGstInclusive: boolean;
  paymentMode: "cash" | "upi" | "bank" | "other";
  isCreditBill: boolean;
  items: {
    medicineId: string;
    pendingNewMedicine?: {
      name: string;
      company: string | null;
      hsnCode: string | null;
      gstPercent: 0 | 5 | 18;
      sellingPrice: number;
      unitLabel: string;
    };
    batchNo: string;
    expiryDate: string;
    quantity: string;
    freeQuantity: string;
    mrp: string;
    discountPercent: string;
    unitCost: string;
    gstPercent: string;
    scanFlag?: string;
  }[];
};

const MAX_IMAGE_DIM = 2048;
// Mirrors the limits in app/api/purchases/scan-bill/route.ts.
const MAX_FILES = 4;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const KNOWN_SCAN_ERRORS = new Set(["noApiKey", "rateLimited", "invalidFile", "fileTooLarge", "extractionFailed", "notAuthorized"]);

async function prepareUploadFile(file: File): Promise<File> {
  const lower = file.name.toLowerCase();
  const isHeic = file.type === "image/heic" || file.type === "image/heif" || lower.endsWith(".heic") || lower.endsWith(".heif");
  if (file.type === "application/pdf" || lower.endsWith(".pdf")) {
    return file;
  }

  let workingBlob: Blob = file;
  if (isHeic) {
    const heic2any = (await import("heic2any")).default;
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
    workingBlob = Array.isArray(converted) ? converted[0] : converted;
  }

  // Downscale large camera photos to max 2048px JPEG so mobile uploads stay fast and under Vercel's 4.5 MB cap.
  const url = URL.createObjectURL(workingBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image decode failed"));
      el.src = url;
    });
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);
    const jpegBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!jpegBlob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "bill";
    return new File([jpegBlob], `${baseName}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ScanBillPanel({
  suppliers,
  medicines,
  selectedSupplierId,
  storeName,
  storeGstin,
  todayYmd,
  autoOpen = false,
  onApply,
}: {
  suppliers: KnownSupplier[];
  medicines: KnownMedicine[];
  selectedSupplierId?: string;
  storeName?: string | null;
  storeGstin?: string | null;
  todayYmd: string;
  autoOpen?: boolean;
  onApply: (data: AppliedScannedBill) => void;
}) {
  const t = useTranslations("Purchases");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoOpenedRef = useRef(false);
  const appendModeRef = useRef(false);
  // After a scan is applied the form's supplier came from that scan, not from the user, so it must not be
  // carried over to the next bill (which may be from a different agency).
  const appliedOnceRef = useRef(false);
  const dupCheckSeqRef = useRef(0);
  const [lastPages, setLastPages] = useState<File[]>([]);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [rawBill, setRawBill] = useState<ExtractedBill | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzedBill | null>(null);
  const [pickedSupplierId, setPickedSupplierId] = useState<number | null>(null);
  const [saveGstin, setSaveGstin] = useState(true);
  const [newSupName, setNewSupName] = useState("");
  const [newSupGstin, setNewSupGstin] = useState("");
  const [newSupPhone, setNewSupPhone] = useState("");
  const [newSupAddress, setNewSupAddress] = useState("");
  const [duplicateInfo, setDuplicateInfo] = useState<{ id: number; purchaseDate: string; total: number } | null>(null);
  const [fillOtcDefaults, setFillOtcDefaults] = useState(false);

  useEffect(() => {
    if (autoOpen && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      const timer = setTimeout(() => fileInputRef.current?.click(), 150);
      return () => clearTimeout(timer);
    }
  }, [autoOpen]);

  function showScanError(errCode: string) {
    setScanError(errCode);
    toast.error(t(`scan.errors.${errCode}` as Parameters<typeof t>[0]));
  }

  async function refreshDuplicate(supplierId: number | null, invoiceNumber: string | null | undefined) {
    const seq = ++dupCheckSeqRef.current;
    setDuplicateInfo(null);
    const invNo = invoiceNumber?.trim();
    if (!supplierId || !invNo) return;
    try {
      const dup = await checkDuplicatePurchaseInvoice(supplierId, invNo);
      // Ignore a slow answer for a supplier the user has already switched away from.
      if (seq === dupCheckSeqRef.current) setDuplicateInfo(dup.duplicate);
    } catch {
      /* the warning is a nice-to-have; never block the scan on it */
    }
  }

  function pickSupplier(id: number | null) {
    setPickedSupplierId(id);
    void refreshDuplicate(id, rawBill?.invoice.invoiceNumber);
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const appending = appendModeRef.current;
    appendModeRef.current = false;
    const picked = Array.from(fileList);
    setScanning(true);
    setScanError(null);
    setDuplicateInfo(null);
    setFillOtcDefaults(false);

    try {
      // One at a time: decoding several 12 MP camera photos at once can run a low-end phone out of memory.
      const prepared: File[] = [];
      for (const f of picked) prepared.push(await prepareUploadFile(f));

      const hasPdf = prepared.some((f) => f.type === "application/pdf");
      // A phone camera takes one photo per pick, so "Add page" re-reads the earlier pages together with the new one.
      const pages = (appending && !hasPdf ? [...lastPages, ...prepared] : prepared).slice(0, MAX_FILES);
      if (hasPdf && pages.length > 1) {
        showScanError("invalidFile");
        return;
      }
      const totalBytes = pages.reduce((sum, f) => sum + f.size, 0);
      if (totalBytes > MAX_TOTAL_BYTES) {
        showScanError("fileTooLarge");
        return;
      }

      const fd = new FormData();
      for (const f of pages) fd.append("files", f);

      const res = await fetch("/api/purchases/scan-bill", { method: "POST", body: fd });
      // Vercel answers an over-size body (413) or a timeout (504) with a non-JSON page.
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; bill?: ExtractedBill; error?: string };

      if (!res.ok || !payload.ok || !payload.bill) {
        const fallback = res.status === 413 ? "fileTooLarge" : "extractionFailed";
        showScanError(payload.error && KNOWN_SCAN_ERRORS.has(payload.error) ? payload.error : fallback);
        return;
      }
      setLastPages(hasPdf ? [] : pages);

      const analyzed = analyzeExtractedBill({
        bill: payload.bill,
        suppliers,
        medicines,
        storeName,
        storeGstin,
      });

      setRawBill(payload.bill);
      setAnalysis(analyzed);

      const matchedId = analyzed.supplierMatch.matchedSupplier?.id ?? null;
      // Opened from a supplier's page and the bill matched nobody: keep that supplier rather than
      // proposing a new (likely duplicate) one. The user can still switch to "create new".
      const userSupplierId = appliedOnceRef.current ? undefined : selectedSupplierId;
      const preselectedId =
        userSupplierId && suppliers.some((s) => String(s.id) === userSupplierId) ? Number(userSupplierId) : null;
      const initialPick = matchedId ?? preselectedId;
      setPickedSupplierId(initialPick);
      setSaveGstin(analyzed.supplierMatch.canSaveGstinToMatched);
      setNewSupName(payload.bill.supplier.name ?? "");
      setNewSupGstin(analyzed.supplierMatch.extractedGstin ?? "");
      setNewSupPhone(payload.bill.supplier.phone ?? "");
      setNewSupAddress(payload.bill.supplier.address ?? "");

      // Warn if the user opened Scan Bill from a specific supplier page but the bill is from a different agency.
      if (userSupplierId && matchedId && String(matchedId) !== userSupplierId) {
        toast.warning(t("scan.differentSupplierWarning"));
      }

      await refreshDuplicate(initialPick, payload.bill.invoice.invoiceNumber);

      toast.success(t("scan.extractedToast", { count: analyzed.items.length }));
    } catch (err) {
      console.error("Scan bill failed:", err);
      setScanError("extractionFailed");
      toast.error(t("scan.errors.extractionFailed"));
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function applyToForm() {
    if (!rawBill || !analysis) return;

    const invNo = rawBill.invoice.invoiceNumber?.trim() ?? "";
    const otcBatch = defaultOtcBatchNo(invNo);
    const otcExpiry = defaultOtcExpiry(todayYmd, 3);

    const mappedItems = analysis.items.map((item) => {
      const batchNo = item.normalizedBatch || (fillOtcDefaults ? otcBatch : "");
      const expiryDate = item.normalizedExpiry || (fillOtcDefaults ? otcExpiry : "");
      const flags: string[] = [];
      if (item.mathMismatch) flags.push(t("scan.flagMath"));
      if (item.gstAdjusted) flags.push(t("scan.flagGst"));
      if (!batchNo || !expiryDate) flags.push(t("scan.flagMissingBatch"));
      const pack = item.matchedMedicine?.secondary_pack_size;
      const packLabel = item.matchedMedicine?.secondary_unit_label;
      if (pack && pack > 1 && packLabel) {
        flags.push(t("scan.flagPack", { size: pack, pack: packLabel, unit: item.matchedMedicine?.unit_label ?? "unit" }));
      }

      return {
        medicineId: item.matchedMedicine ? String(item.matchedMedicine.id) : "",
        ...(item.matchedMedicine
          ? {}
          : {
              pendingNewMedicine: {
                name: item.rawName,
                company: item.manufacturerCode || null,
                hsnCode: item.hsnCode || null,
                gstPercent: item.snappedGst,
                sellingPrice: Number(item.mrp ?? item.rate ?? 0),
                unitLabel: "unit",
              },
            }),
        batchNo,
        expiryDate,
        quantity: String(Math.max(1, Math.round(item.quantity || 1))),
        freeQuantity: item.freeQuantity > 0 ? String(Math.round(item.freeQuantity)) : "",
        mrp: item.mrp != null ? String(item.mrp) : "",
        discountPercent: item.discountPercent > 0 ? String(item.discountPercent) : "",
        unitCost: String(item.rate),
        gstPercent: String(item.snappedGst),
        scanFlag: flags.length > 0 ? flags.join(" · ") : undefined,
      };
    });

    const isCredit = rawBill.invoice.paymentMode === "credit";
    const paymentMode: "cash" | "upi" | "bank" | "other" =
      rawBill.invoice.paymentMode === "upi"
        ? "upi"
        : rawBill.invoice.paymentMode === "bank"
          ? "bank"
          : "cash";

    onApply({
      matchedSupplierId: pickedSupplierId,
      saveGstinToExisting:
        pickedSupplierId && saveGstin && analysis.supplierMatch.canSaveGstinToMatched
          ? analysis.supplierMatch.extractedGstin
          : null,
      pendingNewSupplier: pickedSupplierId
        ? null
        : {
            name: newSupName.trim() || rawBill.supplier.name || "New Supplier",
            gstNo: newSupGstin.trim() || null,
            phone: newSupPhone.trim() || null,
            address: newSupAddress.trim() || null,
          },
      invoiceNumber: invNo,
      purchaseDate: analysis.normalizedInvoiceDate || todayYmd,
      isGstInclusive: analysis.isGstInclusive,
      paymentMode,
      isCreditBill: isCredit,
      items: mappedItems,
    });

    appliedOnceRef.current = true;
    setRawBill(null);
    setAnalysis(null);
  }

  function resetScan() {
    setLastPages([]);
    setRawBill(null);
    setAnalysis(null);
    setScanError(null);
    setDuplicateInfo(null);
  }

  return (
    <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary shrink-0" />
            <p className="text-sm font-semibold">{t("scan.title")}</p>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("scan.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={scanning}
            onClick={() => {
              appendModeRef.current = false;
              fileInputRef.current?.click();
            }}
            className="gap-1.5"
          >
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {scanning ? t("scan.scanning") : rawBill ? t("scan.rescan") : t("scan.uploadButton")}
          </Button>
          {rawBill && lastPages.length > 0 && lastPages.length < MAX_FILES ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={scanning}
              onClick={() => {
                appendModeRef.current = true;
                fileInputRef.current?.click();
              }}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" />
              {t("scan.addPage", { count: lastPages.length + 1 })}
            </Button>
          ) : null}
          {rawBill ? (
            <Button type="button" variant="ghost" size="sm" onClick={resetScan} aria-label={t("scan.dismiss")}>
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {scanError ? (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{t(`scan.errors.${scanError}` as Parameters<typeof t>[0])}</span>
        </p>
      ) : null}

      {rawBill && analysis ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-3.5 text-sm">
          {/* Wrong-store & Duplicate invoice alerts */}
          {analysis.wrongStoreWarning ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t("scan.wrongStoreWarning", { name: rawBill.billedTo?.name ?? "another store" })}</span>
            </div>
          ) : null}

          {duplicateInfo ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t("scan.duplicateInvoiceWarning", {
                  invoice: rawBill.invoice.invoiceNumber ?? "",
                  date: duplicateInfo.purchaseDate,
                  amount: formatCurrency(duplicateInfo.total),
                })}
              </span>
            </div>
          ) : null}

          {/* Supplier match or auto-create card */}
          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
            {pickedSupplierId ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                  <span>
                    {t("scan.matchedSupplier", {
                      name: suppliers.find((s) => s.id === pickedSupplierId)?.name ?? "",
                      reason: t(
                        `scan.matchReason.${
                          pickedSupplierId === analysis.supplierMatch.matchedSupplier?.id
                            ? (analysis.supplierMatch.matchReason ?? "selected")
                            : "selected"
                        }` as Parameters<typeof t>[0],
                      ),
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  className="text-xs font-medium text-primary hover:underline"
                  onClick={() => pickSupplier(null)}
                >
                  {t("scan.createNewInstead")}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-primary">{t("scan.newSupplierBadge")}</p>
                  {analysis.supplierMatch.suggestedSupplier ? (
                    <button
                      type="button"
                      className="text-xs font-medium text-amber-700 underline dark:text-amber-300"
                      onClick={() => pickSupplier(analysis.supplierMatch.suggestedSupplier!.id)}
                    >
                      {t("scan.didYouMeanSupplier", { name: analysis.supplierMatch.suggestedSupplier.name })}
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <Label className="text-[0.6875rem]">{t("scan.supplierName")}</Label>
                    <Input value={newSupName} onChange={(e) => setNewSupName(e.target.value)} className="h-9 text-base md:text-xs" />
                  </div>
                  <div>
                    <Label className="text-[0.6875rem]">
                      {t("scan.supplierGstin")}{" "}
                      {newSupGstin && !analysis.supplierMatch.gstinValid ? (
                        <span className="text-destructive">({t("scan.checkGstin")})</span>
                      ) : null}
                    </Label>
                    <Input value={newSupGstin} onChange={(e) => setNewSupGstin(e.target.value.toUpperCase())} className="h-9 text-base md:text-xs font-mono" />
                  </div>
                  <div>
                    <Label className="text-[0.6875rem]">{t("scan.supplierPhone")}</Label>
                    <Input value={newSupPhone} onChange={(e) => setNewSupPhone(e.target.value)} className="h-9 text-base md:text-xs" />
                  </div>
                </div>
              </div>
            )}

            {pickedSupplierId && analysis.supplierMatch.canSaveGstinToMatched ? (
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveGstin}
                  onChange={(e) => setSaveGstin(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-input accent-primary"
                />
                <span>{t("scan.saveGstinToSupplier", { gstin: analysis.supplierMatch.extractedGstin ?? "" })}</span>
              </label>
            ) : null}
          </div>

          {/* Summary chips */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1">
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              {rawBill.invoice.invoiceNumber || t("scan.noInvoiceNo")} · {analysis.normalizedInvoiceDate || todayYmd}
            </span>
            <span className="rounded-md border border-border bg-background px-2 py-1">
              {analysis.isGstInclusive ? t("scan.gstInclusiveDetected") : t("scan.gstExclusiveDetected")}
            </span>
            <span className="rounded-md border border-border bg-background px-2 py-1 font-medium">
              {t("scan.itemsSummary", {
                total: analysis.items.length,
                newCount: analysis.items.filter((i) => !i.matchedMedicine).length,
              })}
            </span>
            {rawBill.invoice.netAmount != null ? (
              <span className="rounded-md border border-border bg-background px-2 py-1 font-semibold tabular-nums">
                {t("scan.billTotal", { amount: formatCurrency(rawBill.invoice.netAmount) })}
              </span>
            ) : null}
          </div>

          {/* Missing Batch / Expiry 1-click helper */}
          {analysis.missingBatchCount > 0 || analysis.missingExpiryCount > 0 ? (
            <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs", fillOtcDefaults ? "border-primary/30 bg-primary/5" : "border-amber-300 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/15")}>
              <span>
                {t("scan.missingBatchNotice", {
                  batchCount: analysis.missingBatchCount,
                  expiryCount: analysis.missingExpiryCount,
                })}
              </span>
              <Button
                type="button"
                size="sm"
                variant={fillOtcDefaults ? "default" : "outline"}
                onClick={() => setFillOtcDefaults((v) => !v)}
                className="h-7 text-xs"
              >
                {fillOtcDefaults ? t("scan.otcDefaultsApplied") : t("scan.fillOtcDefaults")}
              </Button>
            </div>
          ) : null}

          {analysis.mathMismatchCount > 0 ? (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {t("scan.mathMismatchSummary", { count: analysis.mathMismatchCount })}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={resetScan}>
              {t("scan.cancel")}
            </Button>
            <Button type="button" size="sm" onClick={applyToForm} className="gap-1.5">
              <Upload className="h-3.5 w-3.5" />
              {t("scan.applyToForm")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
