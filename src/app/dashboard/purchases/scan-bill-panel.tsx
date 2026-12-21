"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileText, Images, Loader2, Plus, RotateCw, Sparkles, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  analyzeExtractedBill,
  convertPackLineToUnits,
  defaultOtcBatchNo,
  defaultOtcExpiry,
  type AnalyzedBill,
  type ExtractedBill,
  type KnownMedicine,
  type KnownSupplier,
} from "@/lib/purchase-bill-scan";
import { checkDuplicatePurchaseInvoice } from "@/lib/actions/purchases";
import { getStoreCompanyNames } from "@/lib/actions/companies";
import { resolveBillCompany, type CompanyCount } from "@/lib/company-names";
import { CompanyInput } from "@/components/company-input";
import { ScannedItemsPreview } from "./scanned-items-preview";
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
      secondaryPackSize?: number | null;
      secondaryUnitLabel?: string | null;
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

const MAKER_NAMES_KEY = "rxsync_maker_names";
function readMakerNames(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MAKER_NAMES_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
function rememberMakerNames(names: Record<string, string>) {
  try {
    const filled = Object.fromEntries(Object.entries(names).filter(([, v]) => v.trim()));
    localStorage.setItem(MAKER_NAMES_KEY, JSON.stringify({ ...readMakerNames(), ...filled }));
  } catch {
    /* storage blocked: asked again next time */
  }
}

const MAX_IMAGE_DIM = 2048;
// Mirrors the limits in app/api/purchases/scan-bill/route.ts.
const MAX_FILES = 4;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const KNOWN_SCAN_ERRORS = new Set(["noApiKey", "notABill", "notEnglish", "unclearPhoto", "rateLimited", "invalidFile", "fileTooLarge", "extractionFailed", "notAuthorized"]);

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

/** Turns a page the owner rotated in the preview upright before it is read (quarter turns only). */
async function rotateImageFile(file: File, degrees: number): Promise<File> {
  const turn = ((degrees % 360) + 360) % 360;
  if (turn === 0) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image decode failed"));
      el.src = url;
    });
    const sideways = turn === 90 || turn === 270;
    const canvas = document.createElement("canvas");
    canvas.width = sideways ? img.height : img.width;
    canvas.height = sideways ? img.width : img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((turn * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name, { type: "image/jpeg" }) : file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type StagedPage = { key: string; file: File; url: string | null; rotation: number };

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
  // After a scan is applied the form's supplier came from that scan, not from the user, so it must not be
  // carried over to the next bill (which may be from a different agency).
  const appliedOnceRef = useRef(false);
  const dupCheckSeqRef = useRef(0);
  // Pages picked but not read yet: the owner can turn a sideways photo, drop a blurry one or add page 2.
  const [staged, setStaged] = useState<StagedPage[]>([]);
  const stagedRef = useRef<StagedPage[]>([]);
  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);
  const [preparing, setPreparing] = useState(false);
  // Per line: the bill counts strips/boxes ("convert" -> stock in pieces) or pieces ("asBilled"). Pre-filled from
  // lib/pack-text.ts; a line it is unsure about has no entry until the owner picks, and Apply waits for that.
  const [packMode, setPackMode] = useState<Record<number, "convert" | "asBilled">>({});
  const [storeCompanies, setStoreCompanies] = useState<CompanyCount[]>([]);
  const [makerNames, setMakerNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    void getStoreCompanyNames()
      .then((list) => {
        if (!alive) return;
        setStoreCompanies(list);
        setMakerNames((prev) => ({ ...readMakerNames(), ...prev }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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
      // Never auto-open the file picker (phones block input.click() without a user tap); focus the button instead.
      document.getElementById("scan-bill-upload-btn")?.focus();
    }
  }, [autoOpen]);

  // Free the thumbnails' memory when leaving the page.
  useEffect(() => () => stagedRef.current.forEach((p) => p.url && URL.revokeObjectURL(p.url)), []);

  function clearStaged() {
    staged.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    setStaged([]);
  }

  function openPicker() {
    fileInputRef.current?.click();
  }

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
    const picked = Array.from(fileList);
    setScanError(null);
    setPreparing(true);
    try {
      // One at a time: decoding several 12 MP camera photos at once can run a low-end phone out of memory.
      const prepared: File[] = [];
      for (const f of picked) prepared.push(await prepareUploadFile(f));
      const pdf = prepared.find((f) => f.type === "application/pdf");
      const makePage = (file: File): StagedPage => ({
        key: crypto.randomUUID(),
        file,
        url: file.type === "application/pdf" ? null : URL.createObjectURL(file),
        rotation: 0,
      });
      if (pdf) {
        // A PDF already holds every page, so it is read on its own.
        if (picked.length > 1 || staged.length > 0) toast.info(t("scan.pdfAlone"));
        clearStaged();
        setStaged([makePage(pdf)]);
        return;
      }
      const hasPdfStaged = staged.some((p) => !p.url);
      const base = hasPdfStaged ? [] : staged;
      if (hasPdfStaged) clearStaged();
      const room = MAX_FILES - base.length;
      if (prepared.length > room) toast.info(t("scan.maxPages", { count: MAX_FILES }));
      setStaged([...base, ...prepared.slice(0, Math.max(0, room)).map(makePage)]);
    } catch (err) {
      console.error("Preparing bill photo failed:", err);
      showScanError("invalidFile");
    } finally {
      setPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function rotatePage(key: string) {
    setStaged((prev) => prev.map((p) => (p.key === key ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  }

  function removePage(key: string) {
    setStaged((prev) => {
      const gone = prev.find((p) => p.key === key);
      if (gone?.url) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.key !== key);
    });
  }

  async function readBill() {
    if (staged.length === 0) return;
    setScanning(true);
    setScanError(null);
    setDuplicateInfo(null);
    setFillOtcDefaults(false);
    setPackMode({});

    try {
      const pages: File[] = [];
      for (const p of staged) pages.push(p.url ? await rotateImageFile(p.file, p.rotation) : p.file);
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

      const analyzed = analyzeExtractedBill({
        bill: payload.bill,
        suppliers,
        medicines,
        storeName,
        storeGstin,
      });

      setRawBill(payload.bill);
      setAnalysis(analyzed);
      const initialPack: Record<number, "convert" | "asBilled"> = {};
      analyzed.items.forEach((it, i) => {
        if (it.pack.mode !== "ask") initialPack[i] = it.pack.mode;
      });
      setPackMode(initialPack);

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
      showScanError("extractionFailed");
    } finally {
      setScanning(false);
    }
  }

  function choosePack(index: number, mode: "convert" | "asBilled") {
    setPackMode((prev) => ({ ...prev, [index]: mode }));
  }

  // Maker codes printed on the bill ("SKM") for lines that become NEW medicines: matched to the store's companies, else
  // asked here once and remembered on this device. An unknown code is never saved as a company.
  const makerCodes = analysis
    ? [...new Set(analysis.items.flatMap((i) => (!i.matchedMedicine && i.manufacturerCode?.trim() ? [i.manufacturerCode.trim()] : [])))]
    : [];
  const companyFor = (code: string | null | undefined): string => {
    const key = code?.trim();
    if (!key) return "";
    return makerNames[key] ?? resolveBillCompany(key, storeCompanies) ?? "";
  };

  const unansweredPack = analysis ? analysis.items.filter((it, i) => it.pack.mode === "ask" && !packMode[i]).length : 0;

  function applyToForm() {
    if (!rawBill || !analysis) return;
    if (unansweredPack > 0) {
      toast.error(t("scan.pack.blocked", { count: unansweredPack }));
      return;
    }

    rememberMakerNames(makerNames);
    const invNo = rawBill.invoice.invoiceNumber?.trim() ?? "";
    const otcBatch = defaultOtcBatchNo(invNo);
    const otcExpiry = defaultOtcExpiry(todayYmd, 3);

    const mappedItems = analysis.items.map((item, index) => {
      // Quantity, free, cost and MRP always change together, so one piece of stock always has one price.
      const packSize = item.pack.size;
      const converted = packMode[index] === "convert" && packSize > 1
        ? convertPackLineToUnits({ quantity: item.quantity, freeQuantity: item.freeQuantity, rate: item.rate, mrp: item.mrp }, packSize)
        : null;
      // A new medicine is created in the same unit the line is stocked in.
      const setup = item.pack.newMedicine;
      const newMed = converted
        ? { unitLabel: setup?.unitLabel ?? "unit", secondaryPackSize: packSize, secondaryUnitLabel: setup?.secondaryUnitLabel ?? item.pack.packLabel }
        : setup?.secondaryPackSize
          ? { unitLabel: setup.secondaryUnitLabel ?? "strip", secondaryPackSize: null, secondaryUnitLabel: null }
          : { unitLabel: setup?.unitLabel ?? "unit", secondaryPackSize: null, secondaryUnitLabel: null };
      const batchNo = item.normalizedBatch || (fillOtcDefaults ? otcBatch : "");
      const expiryDate = item.normalizedExpiry || (fillOtcDefaults ? otcExpiry : "");
      const flags: string[] = [];
      if (item.mathMismatch) flags.push(t("scan.flagMath"));
      if (item.gstAdjusted) flags.push(t("scan.flagGst"));
      if (!batchNo || !expiryDate) flags.push(t("scan.flagMissingBatch"));
      if (converted) flags.push(t("scan.pack.flagConverted", { qty: item.quantity, pack: item.pack.packLabel, total: converted.quantity, unit: item.pack.unitLabel }));

      return {
        medicineId: item.matchedMedicine ? String(item.matchedMedicine.id) : "",
        ...(item.matchedMedicine
          ? {}
          : {
              pendingNewMedicine: {
                name: item.rawName,
                company: companyFor(item.manufacturerCode).trim() || null,
                hsnCode: item.hsnCode || null,
                gstPercent: item.snappedGst,
                sellingPrice: Number(converted ? (converted.mrp ?? converted.unitCost) : (item.mrp ?? item.rate ?? 0)),
                ...newMed,
              },
            }),
        batchNo,
        expiryDate,
        quantity: String(Math.max(1, converted ? converted.quantity : Math.round(item.quantity || 1))),
        freeQuantity: (converted ? converted.freeQuantity : item.freeQuantity) > 0
          ? String(converted ? converted.freeQuantity : Math.round(item.freeQuantity))
          : "",
        mrp: converted ? (converted.mrp != null ? String(converted.mrp) : "") : item.mrp != null ? String(item.mrp) : "",
        discountPercent: item.discountPercent > 0 ? String(item.discountPercent) : "",
        unitCost: String(converted ? converted.unitCost : item.rate),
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
    clearStaged();
    toast.success(t("scan.appliedToast"));
  }

  function resetScan() {
    clearStaged();
    setPackMode({});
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
          {staged.length === 0 && !rawBill ? (
            <Button id="scan-bill-upload-btn" type="button" variant="default" disabled={preparing} onClick={openPicker} className="min-h-10 sm:min-h-9 gap-1.5">
              {preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              {t("scan.uploadButton")}
            </Button>
          ) : null}
          {rawBill && !scanning ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                // Back to the pages (rotate / add page 2) and read again.
                setRawBill(null);
                setAnalysis(null);
                setDuplicateInfo(null);
              }}
              className="gap-1.5"
            >
              <Images className="h-4 w-4" />
              {t("scan.editPages")}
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

      {staged.length > 0 && !rawBill ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">{t("scan.stagedHint")}</p>
          <div className="flex flex-wrap gap-3">
            {staged.map((page, i) => (
              <div key={page.key} className="flex w-24 flex-col items-center gap-1.5">
                <div className="relative flex h-32 w-24 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                  {page.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local object URL preview, not a remote image
                    <img
                      src={page.url}
                      alt={t("scan.pageLabel", { n: i + 1 })}
                      className="max-h-full max-w-full object-contain transition-transform"
                      style={{ transform: `rotate(${page.rotation}deg)${page.rotation % 180 ? " scale(0.75)" : ""}` }}
                    />
                  ) : (
                    <FileText className="h-8 w-8 text-muted-foreground" />
                  )}
                  <span className="absolute left-1 top-1 rounded bg-background/90 px-1.5 text-[0.625rem] font-semibold">
                    {page.url ? t("scan.pageLabel", { n: i + 1 }) : "PDF"}
                  </span>
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => removePage(page.key)}
                    aria-label={t("scan.removePage", { n: i + 1 })}
                    className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {page.url ? (
                  <Button type="button" variant="outline" size="sm" disabled={scanning} onClick={() => rotatePage(page.key)} className="min-h-10 sm:min-h-8 w-full gap-1 px-1 text-xs">
                    <RotateCw className="h-3.5 w-3.5" />
                    {t("scan.rotate")}
                  </Button>
                ) : null}
              </div>
            ))}
            {staged.length < MAX_FILES && staged.every((p) => p.url) ? (
              <button
                type="button"
                disabled={scanning || preparing}
                onClick={openPicker}
                className="flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
              >
                {preparing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                {t("scan.addPage", { count: staged.length + 1 })}
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" disabled={scanning} onClick={resetScan} className="min-h-10 sm:min-h-9">
              {t("scan.cancel")}
            </Button>
            <Button type="button" disabled={scanning || preparing} onClick={() => void readBill()} className="min-h-10 sm:min-h-9 gap-1.5">
              {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {scanning ? t("scan.scanning") : t("scan.readBill", { count: staged.length })}
            </Button>
          </div>
        </div>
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

          {makerCodes.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs font-semibold">{t("scan.companyTitle")}</p>
              <p className="text-[0.6875rem] text-muted-foreground">{t("scan.companyHint")}</p>
              <div className="grid gap-2 md:grid-cols-2">
                {makerCodes.map((code, i) => (
                  <div key={code} className="flex items-start gap-2">
                    <Label htmlFor={`maker-${i}`} className="block w-20 shrink-0 truncate pt-3 font-mono text-xs" title={code}>{code}</Label>
                    <div className="min-w-0 flex-1">
                      <CompanyInput
                        id={`maker-${i}`}
                        name={`maker-${i}`}
                        value={companyFor(code)}
                        onChange={(next) => setMakerNames((prev) => ({ ...prev, [code]: next }))}
                        placeholder={t("scan.companyPlaceholder")}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <ScannedItemsPreview
            analysis={analysis}
            billTotal={rawBill.invoice.netAmount}
            otcBatch={fillOtcDefaults ? defaultOtcBatchNo(rawBill.invoice.invoiceNumber) : null}
            otcExpiry={fillOtcDefaults ? defaultOtcExpiry(todayYmd, 3) : null}
            packMode={packMode}
            onPackChoice={choosePack}
          />

          {analysis.mathMismatchCount > 0 ? (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {t("scan.mathMismatchSummary", { count: analysis.mathMismatchCount })}
            </p>
          ) : null}

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card/95 pt-2.5 pb-1 backdrop-blur-sm">
            {unansweredPack > 0 ? (
              <p className="mr-auto text-xs font-semibold text-amber-700 dark:text-amber-300">{t("scan.pack.blocked", { count: unansweredPack })}</p>
            ) : null}
            <Button type="button" variant="outline" onClick={resetScan} className="min-h-10 sm:min-h-9">
              {t("scan.cancel")}
            </Button>
            <Button type="button" onClick={applyToForm} disabled={unansweredPack > 0} className="min-h-10 sm:min-h-9 gap-1.5">
              <Upload className="h-3.5 w-3.5" />
              {t("scan.applyToForm")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
