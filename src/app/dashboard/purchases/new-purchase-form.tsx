"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, Trash2, Package } from "lucide-react";
import { toast } from "sonner";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { PurchaseScanBar } from "./purchase-scan-bar";
import type { ScanOutcome } from "@/components/barcode-scanner-dialog";
import { parseScan, scanMatchesBarcode } from "@/lib/barcode-match";
import { SupplierFormDialog } from "@/app/dashboard/suppliers/supplier-form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { SearchableMedicineSelect } from "@/components/searchable-medicine-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { checkDuplicatePurchaseInvoice, createPurchase, prepareScannedPurchaseEntities, updatePurchase } from "@/lib/actions/purchases";
import { updateMedicineGstRates } from "@/lib/actions/medicines";
import { ScanBillPanel, type AppliedScannedBill, type PendingNewSupplier } from "./scan-bill-panel";
import { clearPurchaseDraft, readPurchaseDraft, writePurchaseDraft, type StoredDraft } from "./purchase-draft";
import { cn, formatCurrency } from "@/lib/utils";

const NEW_MEDICINE_VALUE = "__new__";
const NEW_SUPPLIER_VALUE = "__new__";

// The only GST slabs that apply to medical products under the current
// (post 22-Sept-2025) GST rate card — a free-number field let real typos
// like 10%/12% (the old, now-abolished slab) into purchase records.
const GST_SLABS = ["0", "5", "18"];

type Supplier = { id: number; name: string; gst_no?: string | null; phone?: string | null };
type Medicine = {
  id: number;
  name: string;
  unit_label: string;
  gst_percent: number;
  // Lets "Scan to add" resolve a scanned pack to this medicine without a server round-trip.
  barcode?: string | null;
  // This store's own purchase history for the medicine — undefined/null for
  // a brand-new medicine or one never purchased before. Used to flag a line
  // whose unit cost looks like a data-entry typo (see costOutlier below);
  // never blocks saving, just a "double-check this" hint.
  avgPurchaseCost?: number | null;
  purchaseCostStddev?: number | null;
  purchaseCostSampleCount?: number;
  // Outer-pack metadata (e.g. secondary_pack_size=10, secondary_unit_label=
  // "strip" on top of a base unit_label of "tablet"). Optional/nullable —
  // most medicines don't have one configured, and a freshly-created medicine
  // via the inline "+ Add new medicine" flow never has it yet either (its
  // onCreated callback only returns {id,name,unit_label,gst_percent}), so
  // the box calculator below just doesn't offer itself in that case rather
  // than erroring.
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
};

// A distributor's invoice is usually priced per box/carton, but this app
// tracks stock and cost in the smallest sellable unit (matches unit_label) —
// changing that would touch FEFO/sale/purchase RPCs and every report that
// reads quantity_on_hand. Instead this is a pure UI convenience: type what
// the invoice actually says (boxes + price per box) and it fills the real
// Quantity/Unit Cost fields with the equivalent base-unit numbers, exactly
// as if they'd been typed by hand.
function BoxCostCalculator({
  medicine,
  onApply,
  t,
}: {
  medicine: Medicine | undefined;
  onApply: (
    quantity: string,
    unitCost: string,
    boxCalcApplied?: { boxes: number; packLabel: string; boxPrice: number },
  ) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const [open, setOpen] = useState(false);
  const [boxes, setBoxes] = useState("");
  const [boxPrice, setBoxPrice] = useState("");

  const packSize = medicine?.secondary_pack_size;
  const packLabel = medicine?.secondary_unit_label;
  if (!packSize || packSize <= 0 || !packLabel) return null;

  const boxesNum = Number(boxes) || 0;
  const boxPriceNum = Number(boxPrice) || 0;
  const computedQty = Math.round(boxesNum * packSize);
  const computedUnitCost = boxesNum > 0 ? boxPriceNum / (boxesNum * packSize) : 0;
  const canApply = boxesNum > 0 && boxPriceNum > 0 && computedQty > 0;

  const reset = () => {
    setBoxes("");
    setBoxPrice("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-muted-foreground hover:text-primary"
            title={t("enterByBox", { unit: packLabel })}
          />
        }
      >
        <Package className="h-3.5 w-3.5" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <div className="flex flex-col gap-2.5">
          <p className="text-xs font-medium">{t("enterByBoxTitle", { unit: packLabel })}</p>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">{t("boxCount", { unit: packLabel })}</Label>
            <Input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              autoFocus
              value={boxes}
              onChange={(event) => setBoxes(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">{t("boxPrice", { unit: packLabel })}</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={boxPrice}
              onChange={(event) => setBoxPrice(event.target.value)}
            />
          </div>
          {canApply ? (
            <p className="text-xs text-muted-foreground">
              {t("boxCalcPreview", {
                quantity: computedQty,
                unit: medicine.unit_label,
                cost: formatCurrency(computedUnitCost),
              })}
            </p>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={!canApply}
            onClick={() => {
              onApply(String(computedQty), computedUnitCost.toFixed(2), {
                boxes: boxesNum,
                packLabel,
                boxPrice: boxPriceNum,
              });
              setOpen(false);
              reset();
            }}
          >
            {t("applyBoxCalc")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

type LineItem = {
  key: string;
  medicineId: string;
  batchNo: string;
  expiryDate: string;
  quantity: string;
  freeQuantity: string;
  mrp: string;
  discountPercent: string;
  schemePercent: string;
  unitCost: string;
  gstPercent: string;
  boxCalcApplied?: { boxes: number; packLabel: string; boxPrice: number };
  pendingNewMedicine?: {
    name: string;
    company: string | null;
    hsnCode: string | null;
    gstPercent: 0 | 5 | 18;
    sellingPrice: number;
    unitLabel: string;
    /** Strip size when the line was turned into pieces (1 strip = 10 tablets); null = counted as billed. */
    secondaryPackSize?: number | null;
    secondaryUnitLabel?: string | null;
  };
  scanFlag?: string;
};

function emptyItem(): LineItem {
  return {
    key: crypto.randomUUID(),
    medicineId: "",
    batchNo: "",
    expiryDate: "",
    quantity: "",
    freeQuantity: "",
    mrp: "",
    discountPercent: "",
    schemePercent: "",
    unitCost: "",
    gstPercent: "",
  };
}

// Flags a likely data-entry typo: the entered unit cost sits well outside
// what this store has historically paid for the same medicine. Real price
// changes happen too (inflation, a new stockist), so this deliberately
// requires a wide deviation before speaking up — at least 20% away from the
// historical average, or 2 standard deviations for medicines with enough
// purchase history to have a meaningful spread — never a hard block, just a
// "double-check this" hint next to the field.
function getCostOutlierWarning(
  medicine: Medicine | undefined,
  costNum: number,
): { percent: number; direction: "higher" | "lower"; avg: number } | null {
  if (!medicine || !medicine.avgPurchaseCost || !medicine.purchaseCostSampleCount || costNum <= 0) {
    return null;
  }
  const avg = medicine.avgPurchaseCost;
  const stddev = medicine.purchaseCostStddev ?? 0;
  const threshold = Math.max(2 * stddev, 0.2 * avg);
  const deviation = Math.abs(costNum - avg);
  if (deviation <= threshold) return null;
  return {
    percent: Math.round((deviation / avg) * 100),
    direction: costNum > avg ? "higher" : "lower",
    avg,
  };
}

type PurchaseDraft = {
  supplierId: string;
  invoiceNumber: string;
  purchaseDate: string;
  items: LineItem[];
  isGstInclusive: boolean;
  amountPaid: string;
  amountPaidTouched: boolean;
  paymentMode: "cash" | "upi" | "bank" | "other";
  pendingNewSupplier: PendingNewSupplier | null;
  saveGstinToExisting: string | null;
};

const lineHasContent = (i: LineItem) => Boolean(i.medicineId || i.pendingNewMedicine || i.batchNo || i.quantity || i.unitCost);

export type EditingPurchase = {
  id: number;
  supplierId: string;
  invoiceNumber: string;
  purchaseDate: string;
  items: LineItem[];
  amountPaid: string;
  isGstInclusive: boolean;
  /** How the amount paid was paid, when recorded (cash / upi / bank / other). */
  paymentMode?: string | null;
};

const getLocalToday = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

export function NewPurchaseForm({
  storeId = null,
  suppliers,
  medicines,
  editingPurchase,
  initialSupplierId,
  initialMedicineId,
  autoOpenScan = false,
  storeName = null,
  storeGstin = null,
}: {
  /** Set on the new-purchase page: keeps an unfinished purchase on this device. */
  storeId?: number | null;
  suppliers: Supplier[];
  medicines: Medicine[];
  editingPurchase?: EditingPurchase;
  initialSupplierId?: string;
  initialMedicineId?: string;
  autoOpenScan?: boolean;
  storeName?: string | null;
  storeGstin?: string | null;
}) {
  const t = useTranslations("Purchases");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  // Stable across server render and client hydration, unlike the line items'
  // own `key` (crypto.randomUUID()) — used only for DOM ids below, never for
  // React's own key prop, which doesn't need to match between the two passes.
  const formId = useId();
  const [supplierId, setSupplierId] = useState(editingPurchase?.supplierId ?? initialSupplierId ?? "");
  const [invoiceNumber, setInvoiceNumber] = useState(editingPurchase?.invoiceNumber ?? "");
  const [purchaseDate, setPurchaseDate] = useState(
    editingPurchase?.purchaseDate ?? getLocalToday(),
  );
  const [items, setItems] = useState<LineItem[]>(() => {
    if (editingPurchase) return editingPurchase.items;
    if (initialMedicineId) {
      const selected = medicines.find((m) => String(m.id) === initialMedicineId);
      return [{ ...emptyItem(), medicineId: initialMedicineId, gstPercent: selected ? String(selected.gst_percent) : "" }];
    }
    return [emptyItem()];
  });
  const [isGstInclusive, setIsGstInclusive] = useState(editingPurchase?.isGstInclusive ?? true);
  const [amountPaid, setAmountPaid] = useState(editingPurchase?.amountPaid ?? "");
  // When editing, the persisted amount_paid should show as-is (not silently
  // reset to the live total) until the user actually changes it.
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi" | "bank" | "other">(
    ((["cash", "upi", "bank", "other"] as string[]).includes(editingPurchase?.paymentMode ?? "") ? editingPurchase?.paymentMode : "cash") as "cash" | "upi" | "bank" | "other",
  );
  const [amountPaidTouched, setAmountPaidTouched] = useState(!!editingPurchase);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Lines where the owner ticked "also set this medicine's GST": a GST % on a purchase line only changes that
  // purchase's tax maths, while sales bills use the rate saved on the medicine itself.
  const [syncGstKeys, setSyncGstKeys] = useState<Set<string>>(() => new Set());
  const [medicineList, setMedicineList] = useState(medicines);
  const [addMedicineForKey, setAddMedicineForKey] = useState<string | null>(null);
  // Set while the "add new medicine" dialog was opened from an unrecognised scan: the
  // scanned barcode prefills it, and the pack's batch/expiry (GS1) land on the new line.
  const [scanContext, setScanContext] = useState<{ barcode: string; batchNo?: string; expiryDate?: string } | null>(null);
  const [supplierList, setSupplierList] = useState(suppliers);
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [pendingNewSupplier, setPendingNewSupplier] = useState<PendingNewSupplier | null>(null);
  const [saveGstinToExisting, setSaveGstinToExisting] = useState<string | null>(null);

  // --- Unfinished purchase kept on this device ---
  // "checking" until the stored draft was looked for; "offer" while the owner decides (nothing is overwritten then).
  const [draftState, setDraftState] = useState<"checking" | "offer" | "active">("checking");
  const [offeredDraft, setOfferedDraft] = useState<StoredDraft<PurchaseDraft> | null>(null);
  const savedRef = useRef(false);
  const draftStoreId = editingPurchase ? null : storeId;

  useEffect(() => {
    if (draftStoreId === null) return;
    queueMicrotask(() => {
      const draft = readPurchaseDraft<PurchaseDraft>(draftStoreId);
      const usable = draft && Array.isArray(draft.data.items) && draft.data.items.some(lineHasContent);
      setOfferedDraft(usable ? draft : null);
      setDraftState(usable ? "offer" : "active");
    });
  }, [draftStoreId]);

  useEffect(() => {
    if (draftStoreId === null || draftState !== "active") return;
    const timer = setTimeout(() => {
      if (savedRef.current) return;
      if (items.some(lineHasContent)) {
        writePurchaseDraft<PurchaseDraft>(draftStoreId, {
          supplierId, invoiceNumber, purchaseDate, items, isGstInclusive, amountPaid, amountPaidTouched, paymentMode, pendingNewSupplier, saveGstinToExisting,
        });
      } else {
        clearPurchaseDraft(draftStoreId);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [draftStoreId, draftState, supplierId, invoiceNumber, purchaseDate, items, isGstInclusive, amountPaid, amountPaidTouched, paymentMode, pendingNewSupplier, saveGstinToExisting]);

  function continueDraft() {
    const d = offeredDraft?.data;
    if (d) {
      // A supplier or medicine deleted since then is left empty to be picked again.
      setSupplierId(supplierList.some((s) => String(s.id) === d.supplierId) ? d.supplierId : "");
      setInvoiceNumber(d.invoiceNumber);
      setPurchaseDate(d.purchaseDate);
      setItems(d.items.map((i) => (i.medicineId && !medicineList.some((m) => String(m.id) === i.medicineId) ? { ...i, medicineId: "" } : i)));
      setIsGstInclusive(d.isGstInclusive);
      setAmountPaid(d.amountPaid);
      setAmountPaidTouched(d.amountPaidTouched);
      setPaymentMode(d.paymentMode);
      setPendingNewSupplier(d.pendingNewSupplier);
      setSaveGstinToExisting(d.saveGstinToExisting);
    }
    setOfferedDraft(null);
    setDraftState("active");
  }

  function discardDraft() {
    if (draftStoreId !== null) clearPurchaseDraft(draftStoreId);
    setOfferedDraft(null);
    setDraftState("active");
  }

  // --- Same supplier bill entered twice: said while the number is typed, before the lines are filled in ---
  const [duplicateBill, setDuplicateBill] = useState<{ key: string; date: string; total: number } | null>(null);
  const duplicateKey = supplierId && invoiceNumber.trim() ? `${supplierId}|${invoiceNumber.trim()}` : "";
  const editingId = editingPurchase?.id;
  useEffect(() => {
    if (!duplicateKey) return;
    let stale = false;
    const timer = setTimeout(() => {
      void checkDuplicatePurchaseInvoice(Number(supplierId), invoiceNumber)
        .then(({ duplicate }) => {
          if (stale) return;
          setDuplicateBill(duplicate && duplicate.id !== editingId ? { key: duplicateKey, date: duplicate.purchaseDate, total: duplicate.total } : null);
        })
        .catch(() => {}); // only a hint: a dropped connection says nothing
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [duplicateKey, supplierId, invoiceNumber, editingId]);

  function handleApplyScannedBill(data: AppliedScannedBill) {
    if (data.matchedSupplierId) {
      setSupplierId(String(data.matchedSupplierId));
      setPendingNewSupplier(null);
      setSaveGstinToExisting(data.saveGstinToExisting);
    } else if (data.pendingNewSupplier) {
      setSupplierId("");
      setPendingNewSupplier(data.pendingNewSupplier);
      setSaveGstinToExisting(null);
    }
    if (data.invoiceNumber) setInvoiceNumber(data.invoiceNumber);
    if (data.purchaseDate) setPurchaseDate(data.purchaseDate);
    setIsGstInclusive(data.isGstInclusive);
    setPaymentMode(data.paymentMode);
    if (data.isCreditBill) {
      setAmountPaid("0");
      setAmountPaidTouched(true);
    } else {
      setAmountPaid("");
      setAmountPaidTouched(false);
    }
    setItems(
      data.items.map((row) => ({
        key: crypto.randomUUID(),
        medicineId: row.medicineId,
        pendingNewMedicine: row.pendingNewMedicine,
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        quantity: row.quantity,
        freeQuantity: row.freeQuantity,
        mrp: row.mrp,
        discountPercent: row.discountPercent,
        schemePercent: "",
        unitCost: row.unitCost,
        gstPercent: row.gstPercent,
        scanFlag: row.scanFlag,
      })),
    );
    setError(null);
  }

  function handleMedicineCreated(medicine: Medicine) {
    setMedicineList((prev) =>
      [...prev, scanContext ? { ...medicine, barcode: scanContext.barcode } : medicine].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    if (addMedicineForKey) {
      updateItem(addMedicineForKey, {
        medicineId: String(medicine.id),
        gstPercent: String(medicine.gst_percent),
        ...(scanContext?.batchNo ? { batchNo: scanContext.batchNo } : {}),
        ...(scanContext?.expiryDate ? { expiryDate: scanContext.expiryDate } : {}),
      });
    }
    setAddMedicineForKey(null);
    setScanContext(null);
  }

  // Opens "Add medicine" for a pack whose barcode isn't in the catalog yet, targeting
  // the first empty line (or a fresh one) so the new medicine drops straight into it.
  function openAddMedicineForScan(barcode: string, batchNo?: string, expiryDate?: string) {
    const blank = items.find((item) => !item.medicineId);
    let key = blank?.key;
    if (!key) {
      const fresh = emptyItem();
      key = fresh.key;
      setItems((prev) => [...prev, fresh]);
    }
    setScanContext({ barcode, batchNo, expiryDate });
    setAddMedicineForKey(key);
  }

  // One scan = one new stock-in line: the matched medicine, plus batch/expiry when the
  // pack is a GS1 DataMatrix. The same medicine+batch scanned twice is a repeat read,
  // not a second line.
  function handleScan(code: string, source: "camera" | "keyboard"): ScanOutcome {
    const info = parseScan(code);
    if (!info.raw) return { ok: false, label: "" };

    const medicine = medicineList.find((m) => scanMatchesBarcode(info, m.barcode));
    if (!medicine) {
      if (source === "keyboard") {
        openAddMedicineForScan(info.canonical, info.batchNo, info.expiryDate);
      } else {
        toast.error(t("scanUnknownBarcode"));
      }
      return { ok: false, label: info.canonical, unknownCode: info.canonical };
    }

    const wantedBatch = (info.batchNo ?? "").toUpperCase();
    const duplicate = items.some(
      (item) =>
        item.medicineId === String(medicine.id) && item.batchNo.trim().toUpperCase() === wantedBatch,
    );
    if (duplicate) {
      toast.info(t("scanAlreadyAdded", { name: medicine.name }));
      return { ok: true, label: medicine.name };
    }

    const patch: Partial<LineItem> = {
      medicineId: String(medicine.id),
      gstPercent: String(medicine.gst_percent),
      ...(info.batchNo ? { batchNo: info.batchNo } : {}),
      ...(info.expiryDate ? { expiryDate: info.expiryDate } : {}),
    };
    setItems((prev) => {
      const blankIndex = prev.findIndex((item) => !item.medicineId);
      if (blankIndex >= 0) {
        return prev.map((item, index) => (index === blankIndex ? { ...item, ...patch } : item));
      }
      return [...prev, { ...emptyItem(), ...patch }];
    });
    if (source === "keyboard") toast.success(t("scanAdded", { name: medicine.name }));
    return { ok: true, label: medicine.name };
  }

  function handleSupplierCreated(supplier: { id: number; name: string }) {
    setSupplierList((prev) => [...prev, supplier].sort((a, b) => a.name.localeCompare(b.name)));
    setSupplierId(String(supplier.id));
    setAddSupplierOpen(false);
  }

  function updateItem(key: string, patch: Partial<LineItem>) {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function removeItem(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.key !== key) : prev));
  }

  function getMedicineUnitLabel(medicineId: string) {
    return medicineList.find((medicine) => String(medicine.id) === medicineId)?.unit_label;
  }

  // Unit cost is GST-inclusive by default (reverse calc, same as Billing),
  // or exclusive (GST added on top) when the toggle below is switched off.
  let subtotal = 0; // Taxable value
  let gstTotal = 0;
  let total = 0;
  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const cost = Number(item.unitCost) || 0;
    const discount = Number(item.discountPercent) || 0;
    const scheme = Number(item.schemePercent) || 0;
    const gstPercent = Number(item.gstPercent) || 0;

    // Must mirror create_purchase/update_purchase exactly (both compound Dis %
    // and Sch % as two separate discounts) — this preview is what the user
    // decides "amount paid" and reviews the total against before saving, so it
    // has to match what the server will actually charge, not just approximate it.
    let lineInclusive: number;
    let lineTaxable: number;
    if (isGstInclusive) {
      lineInclusive = qty * cost * (1 - discount / 100) * (1 - scheme / 100);
      lineTaxable = lineInclusive / (1 + gstPercent / 100);
    } else {
      lineTaxable = qty * cost * (1 - discount / 100) * (1 - scheme / 100);
      lineInclusive = lineTaxable * (1 + gstPercent / 100);
    }

    total += lineInclusive;
    subtotal += lineTaxable;
    gstTotal += lineInclusive - lineTaxable;
  }

  const effectiveAmountPaid = amountPaidTouched ? Number(amountPaid) || 0 : total;
  const outstanding = Math.max(0, total - effectiveAmountPaid);

  function renderGstSyncHint(item: LineItem) {
    const med = medicineList.find((m) => String(m.id) === item.medicineId);
    // Not when editing an old purchase: its lines keep the rate of the day, which legitimately differs from today's.
    if (editingPurchase || !med || item.gstPercent === "" || Number(med.gst_percent) === Number(item.gstPercent)) return null;
    return (
      <label className="mt-1 flex cursor-pointer items-start gap-1 text-[0.625rem] leading-tight text-muted-foreground">
        <input
          type="checkbox"
          className="mt-0.5 size-3 accent-primary"
          checked={syncGstKeys.has(item.key)}
          onChange={(event) =>
            setSyncGstKeys((prev) => {
              const next = new Set(prev);
              if (event.target.checked) next.add(item.key);
              else next.delete(item.key);
              return next;
            })
          }
        />
        <span>{t("updateMedicineGst", { rate: Number(item.gstPercent) })}</span>
      </label>
    );
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!supplierId && !pendingNewSupplier) {
      setError("errorSelectSupplier");
      return;
    }

    const parsedItems = items.map((item) => ({
      medicineId: Number(item.medicineId),
      batchNo: item.batchNo.trim(),
      expiryDate: item.expiryDate,
      quantity: Number(item.quantity),
      freeQuantity: Number(item.freeQuantity) || 0,
      mrp: Number(item.mrp) || 0,
      discountPercent: Number(item.discountPercent) || 0,
      schemePercent: Number(item.schemePercent) || 0,
      unitCost: Number(item.unitCost),
      gstPercent: Number(item.gstPercent) || 0,
    }));

    if (
      items.some((raw, idx) => {
        const item = parsedItems[idx];
        const hasMed = Boolean(item.medicineId) || Boolean(raw.pendingNewMedicine);
        return (
          !hasMed ||
          !item.batchNo ||
          !item.expiryDate ||
          !item.quantity ||
          item.quantity < 1 ||
          !item.unitCost ||
          item.unitCost <= 0
        );
      })
    ) {
      setError("errorIncompleteItems");
      return;
    }

    // An existing line's batch may have legitimately expired since the
    // purchase was first recorded — only block genuinely new expiry dates.
    const today = getLocalToday();
    if (!editingPurchase && parsedItems.some((item) => item.expiryDate < today)) {
      setError("errorExpiredBatch");
      return;
    }

    if (amountPaidTouched && effectiveAmountPaid > total) {
      setError("errorAmountPaidExceedsTotal");
      return;
    }

    const parsedAmountPaid = amountPaidTouched ? effectiveAmountPaid : null;

    startTransition(async () => {
      let resolvedSupplierId = Number(supplierId);
      let resolvedItems = parsedItems;

      if (!editingPurchase && (pendingNewSupplier || saveGstinToExisting || items.some((i) => !i.medicineId && i.pendingNewMedicine))) {
        const newMedicines = items.flatMap((raw, lineIndex) =>
          !raw.medicineId && raw.pendingNewMedicine ? [{ lineIndex, ...raw.pendingNewMedicine }] : [],
        );
        const prep = await prepareScannedPurchaseEntities({
          existingSupplierId: supplierId ? Number(supplierId) : null,
          saveGstinToExisting: supplierId ? saveGstinToExisting : null,
          newSupplier: !supplierId ? pendingNewSupplier : null,
          newMedicines,
        });
        const createdByIdx = new Map((prep.createdMedicines ?? []).map((m) => [m.lineIndex, m]));

        // Persist the created supplier & medicines in local form state immediately (even when a later step
        // failed) so retrying Save reuses them instead of creating a duplicate supplier.
        const createdSup = prep.supplier;
        if (createdSup) {
          setSupplierList((prev) =>
            prev.some((s) => s.id === createdSup.id)
              ? prev.map((s) => (s.id === createdSup.id ? createdSup : s))
              : [...prev, createdSup].sort((a, b) => a.name.localeCompare(b.name)),
          );
          setSupplierId(String(createdSup.id));
          setPendingNewSupplier(null);
          setSaveGstinToExisting(null);
        }
        if ((prep.createdMedicines ?? []).length > 0) {
          setMedicineList((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const added = (prep.createdMedicines ?? [])
              .filter((m) => !existingIds.has(m.id))
              .map((m) => ({ id: m.id, name: m.name, unit_label: m.unit_label, gst_percent: m.gst_percent }));
            return added.length > 0 ? [...prev, ...added].sort((a, b) => a.name.localeCompare(b.name)) : prev;
          });
          setItems((prev) =>
            prev.map((row, idx) => {
              const created = createdByIdx.get(idx);
              return created ? { ...row, medicineId: String(created.id), pendingNewMedicine: undefined } : row;
            }),
          );
        }

        if (prep.error || !createdSup) {
          toast.error(
            prep.error === "medicineUnitMismatch"
              ? t("scan.pack.unitMismatch", { name: prep.errorName ?? "" })
              : t("errorSaveFailed"),
          );
          return;
        }
        resolvedSupplierId = createdSup.id;
        resolvedItems = parsedItems.map((it, idx) => {
          const created = createdByIdx.get(idx);
          return created ? { ...it, medicineId: created.id } : it;
        });
      }

      const result = editingPurchase
        ? await updatePurchase({
            purchaseId: editingPurchase.id,
            supplierId: resolvedSupplierId,
            invoiceNumber: invoiceNumber.trim(),
            purchaseDate,
            items: resolvedItems,
            amountPaid: parsedAmountPaid,
            isGstInclusive,
            paymentMode: effectiveAmountPaid > 0 ? paymentMode : undefined,
          })
        : await createPurchase({
            supplierId: resolvedSupplierId,
            invoiceNumber: invoiceNumber.trim(),
            purchaseDate,
            items: resolvedItems,
            amountPaid: parsedAmountPaid,
            isGstInclusive,
            paymentMode: effectiveAmountPaid > 0 ? paymentMode : undefined,
          });

      if (result.error) {
        if (result.error === "expiredBatch") {
          toast.error(t("errorExpiredBatch"));
        } else if (result.error === "stockAlreadySold") {
          toast.error(
            "medicineName" in result && result.medicineName
              ? t("errorStockAlreadySoldNamed", { medicine: result.medicineName })
              : t("errorStockAlreadySold"),
          );
        } else if (result.error === "amountPaidExceedsTotal") {
          toast.error(t("errorAmountPaidExceedsTotal"));
        } else {
          toast.error(t("errorSaveFailed"));
        }
        return;
      }

      savedRef.current = true;
      if (draftStoreId !== null) clearPurchaseDraft(draftStoreId);

      // Ticked lines: also save the new rate on the medicine so future sales bills use it. Best effort,
      // the purchase itself is already saved.
      const gstByRate = new Map<number, number[]>();
      for (const line of items) {
        if (!syncGstKeys.has(line.key) || !line.medicineId || line.gstPercent === "") continue;
        const rate = Number(line.gstPercent);
        gstByRate.set(rate, [...(gstByRate.get(rate) ?? []), Number(line.medicineId)]);
      }
      for (const [rate, ids] of gstByRate) {
        const sync = await updateMedicineGstRates(ids, rate);
        if (sync.error) toast.error(t("syncGstFailed"));
      }

      toast.success(editingPurchase ? t("purchaseUpdated") : t("purchaseSaved"));
      router.push("/dashboard/purchases");
    });
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {offeredDraft ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t("draftTitle")}</p>
              <p className="text-xs text-muted-foreground">
                {t("draftInfo", {
                  count: offeredDraft.data.items.filter(lineHasContent).length,
                  when: new Date(offeredDraft.savedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
                })}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" onClick={continueDraft}>{t("draftContinue")}</Button>
              <Button type="button" variant="outline" onClick={discardDraft}>{t("draftDiscard")}</Button>
            </div>
          </div>
        ) : null}
        {!editingPurchase ? (
          <ScanBillPanel
            suppliers={supplierList.map((s) => ({
              id: s.id,
              name: s.name,
              gst_no: s.gst_no ?? null,
              phone: s.phone ?? null,
            }))}
            medicines={medicineList}
            selectedSupplierId={supplierId || undefined}
            storeName={storeName}
            storeGstin={storeGstin}
            todayYmd={getLocalToday()}
            autoOpen={autoOpenScan}
            onApply={handleApplyScannedBill}
          />
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label>{t("supplier")}</Label>
            {pendingNewSupplier && !supplierId ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
                <span className="truncate font-medium">
                  {t("scan.newSupplierInline", { name: pendingNewSupplier.name })}
                </span>
                <button
                  type="button"
                  className="shrink-0 font-medium text-primary hover:underline"
                  onClick={() => setPendingNewSupplier(null)}
                >
                  {t("scan.changeSupplier")}
                </button>
              </div>
            ) : (
            <Select
              value={supplierId}
              onValueChange={(value) => {
                if (value === NEW_SUPPLIER_VALUE) {
                  setAddSupplierOpen(true);
                  return;
                }
                setSupplierId(value ?? "");
                setPendingNewSupplier(null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("selectSupplier")}>
                  {(value: string | null) =>
                    supplierList.find((supplier) => String(supplier.id) === value)?.name ??
                    t("selectSupplier")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_SUPPLIER_VALUE} className="font-medium text-primary">
                  <Plus className="h-3.5 w-3.5" />
                  {t("addNewSupplier")}
                </SelectItem>
                {supplierList.length > 0 ? <SelectSeparator /> : null}
                {supplierList.map((supplier) => (
                  <SelectItem key={supplier.id} value={String(supplier.id)}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="invoiceNumber">{t("invoiceNumber")}</Label>
            <Input
              id="invoiceNumber"
              autoComplete="off"
              value={invoiceNumber}
              onChange={(event) => setInvoiceNumber(event.target.value)}
            />
            {duplicateBill && duplicateBill.key === duplicateKey ? (
              <p role="alert" className="text-xs font-medium text-warning">
                {t("scan.duplicateInvoiceWarning", { invoice: invoiceNumber.trim(), date: duplicateBill.date, amount: formatCurrency(duplicateBill.total) })}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="purchaseDate">{t("purchaseDate")}</Label>
            <Input
              id="purchaseDate"
              type="date"
              value={purchaseDate}
              onChange={(event) => setPurchaseDate(event.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
          <Switch id="isGstInclusive" checked={isGstInclusive} onCheckedChange={setIsGstInclusive} />
          <Label htmlFor="isGstInclusive" className="cursor-pointer text-sm font-medium">
            {t("pricesIncludeGst")}
          </Label>
          <span className="text-xs text-muted-foreground">{t("pricesIncludeGstHint")}</span>
        </div>

        <div className="flex flex-col gap-3">
          <Label>{t("items")}</Label>
          <PurchaseScanBar
            onScan={handleScan}
            onUnknown={(barcode) => openAddMedicineForScan(barcode)}
          />

          {/* Desktop with a mouse (lg and up; tablets, also sideways, get the cards below: this table is 1500px wide): dense invoice-style table, one row per line —
              matches the layout distributors' own paper invoices already use
              (a real store owner asked for this explicitly), so a pharmacist
              transcribing from a paper bill can scan column-for-column. */}
          <div className="hidden overflow-hidden rounded-lg border border-border lg:pointer-fine:block">
            {/* Live-verified bug (reported as "MRP is missing / field too
                small"): with this table's default table-layout (`auto`), and
                even under `table-layout: fixed` alone, this many narrow
                numeric columns competing for space next to a wide Medicine
                column and a native type="date" input (which has its own
                unshrinkable minimum render width) made the browser squeeze
                MRP/Free/Dis %/Sch % far below their declared width — down to
                a sliver too narrow to paint their own value at all, even
                though the underlying input DOM value was always correct
                (confirmed live: MRP's real .value was "1110.50" the whole
                time — a pure paint bug, no data was ever lost). Neither
                table-fixed nor an explicit <colgroup> alone fixed it — empirically,
                both only stopped *disproportionately* squeezing certain
                columns once the table also had enough total min-width to
                render every column at its full declared size without any
                columns needing to shrink at all. 1500px comfortably covers
                the ~1156px sum of every column below; the existing
                overflow-x-auto wrapper (from the shared Table component)
                already handles horizontal scroll on narrower screens — this
                table already required that scroll before this fix too. */}
            <Table style={{ tableLayout: "fixed", minWidth: "1500px" }}>
              <colgroup>
                <col style={{ width: "32px" }} />
                <col style={{ width: "220px" }} />
                <col style={{ width: "112px" }} />
                <col style={{ width: "144px" }} />
                <col style={{ width: "80px" }} />
                <col style={{ width: "80px" }} />
                <col style={{ width: "64px" }} />
                <col style={{ width: "64px" }} />
                <col style={{ width: "64px" }} />
                <col style={{ width: "64px" }} />
                <col style={{ width: "96px" }} />
                <col style={{ width: "96px" }} />
                <col style={{ width: "40px" }} />
              </colgroup>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">#</TableHead>
                  <TableHead className="w-[13.75rem]">{t("medicine")}</TableHead>
                  <TableHead className="w-28">{t("batchNo")}</TableHead>
                  <TableHead className="w-36">{t("expiryDate")}</TableHead>
                  <TableHead className="w-20">MRP</TableHead>
                  <TableHead className="w-20">GST %</TableHead>
                  <TableHead className="w-16">{t("quantity")}</TableHead>
                  <TableHead className="w-16">Free</TableHead>
                  <TableHead className="w-16">Dis %</TableHead>
                  <TableHead className="w-16">Sch %</TableHead>
                  <TableHead className="w-24">{t("unitCost")}</TableHead>
                  <TableHead className="w-24 text-right">{t("lineTotal")}</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, index) => {
                  const mrpNum = Number(item.mrp);
                  const unitCostNum = Number(item.unitCost);
                  const hasMargin = mrpNum > 0 && unitCostNum > 0;
                  const isNegativeMargin = hasMargin && unitCostNum > mrpNum;
                  const marginPercent = hasMargin ? Math.round(((mrpNum - unitCostNum) / mrpNum) * 1000) / 10 : null;
                  const costOutlier = getCostOutlierWarning(
                    medicineList.find((m) => String(m.id) === item.medicineId),
                    unitCostNum,
                  );
                  // Gross amount (rate × qty), matching how distributor invoices
                  // themselves display the line "Amount" column — Dis %/Sch % are
                  // real discounts, but they're applied in the invoice's own total/
                  // GST math (and here, server-side in create_purchase/update_purchase),
                  // never subtracted from the per-line figure shown per item.
                  const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitCost) || 0);

                  return (
                    <TableRow key={item.key}>
                      <TableCell className="p-2 text-muted-foreground">{index + 1}</TableCell>
                      <TableCell className="p-2">
                        {!item.medicineId && item.pendingNewMedicine ? (
                          <div className="rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-primary">
                                {t("scan.newMedicineBadge", { name: item.pendingNewMedicine.name })}
                              </span>
                              <button
                                type="button"
                                className="shrink-0 text-[0.6875rem] underline text-muted-foreground hover:text-foreground"
                                onClick={() => updateItem(item.key, { pendingNewMedicine: undefined })}
                              >
                                {t("scan.linkExisting")}
                              </button>
                            </div>
                            {item.pendingNewMedicine.hsnCode ? (
                              <span className="block text-[0.625rem] text-muted-foreground">HSN {item.pendingNewMedicine.hsnCode}</span>
                            ) : null}
                          </div>
                        ) : (
                        <SearchableMedicineSelect
                          id={`${formId}-${index}-medicine-table`}
                          medicines={medicineList}
                          value={item.medicineId}
                          onValueChange={(value) => {
                            if (value === NEW_MEDICINE_VALUE) {
                              setAddMedicineForKey(item.key);
                              return;
                            }
                            const selected = medicineList.find((m) => String(m.id) === value);
                            updateItem(item.key, {
                              medicineId: value ?? "",
                              gstPercent: selected ? String(selected.gst_percent) : item.gstPercent,
                            });
                          }}
                          placeholder={t("selectMedicine")}
                          searchPlaceholder={t("searchMedicinePlaceholder")}
                          noResultsText={t("noMedicinesFound")}
                          extraOption={{
                            value: NEW_MEDICINE_VALUE,
                            label: (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                {t("addNewMedicine")}
                              </>
                            ),
                          }}
                        />
                        )}
                        {item.scanFlag ? (
                          <span className="mt-0.5 block text-[0.625rem] font-medium text-amber-700 dark:text-amber-300">
                            {item.scanFlag}
                          </span>
                        ) : null}
                        {getMedicineUnitLabel(item.medicineId) ? (
                          <span className="mt-0.5 block truncate text-[0.625rem] text-muted-foreground">
                            {getMedicineUnitLabel(item.medicineId)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label={t("batchNo")}
                          autoComplete="off"
                          value={item.batchNo}
                          onChange={(event) => updateItem(item.key, { batchNo: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label={t("expiryDate")}
                          type="date"
                          min={editingPurchase ? undefined : getLocalToday()}
                          value={item.expiryDate}
                          required
                          onChange={(event) => updateItem(item.key, { expiryDate: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label="MRP"
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.mrp}
                          onChange={(event) => updateItem(item.key, { mrp: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Select
                          value={item.gstPercent}
                          onValueChange={(value) => updateItem(item.key, { gstPercent: value ?? "" })}
                        >
                          <SelectTrigger aria-label="GST %">
                            <SelectValue placeholder="GST %">
                              {(value: string | null) => (value ? `${value}%` : "—")}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {GST_SLABS.map((slab) => (
                              <SelectItem key={slab} value={slab}>
                                {slab}%
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {renderGstSyncHint(item)}
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label={t("quantity")}
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={item.quantity}
                          onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                        />
                        <BoxCostCalculator
                          medicine={medicineList.find((m) => String(m.id) === item.medicineId)}
                          onApply={(quantity, unitCost, boxCalcApplied) =>
                            updateItem(item.key, { quantity, unitCost, boxCalcApplied })
                          }
                          t={t}
                        />
                        {item.boxCalcApplied ? (
                          <p className="mt-0.5 text-[0.59375rem] font-semibold text-primary">
                            📦 {item.boxCalcApplied.boxes} {item.boxCalcApplied.packLabel} @ ₹{item.boxCalcApplied.boxPrice}/{item.boxCalcApplied.packLabel}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label="Free Qty"
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={item.freeQuantity}
                          onChange={(event) => updateItem(item.key, { freeQuantity: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label="Dis %"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={item.discountPercent}
                          onChange={(event) => updateItem(item.key, { discountPercent: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label="Sch %"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={item.schemePercent}
                          onChange={(event) => updateItem(item.key, { schemePercent: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="p-2">
                        <Input
                          aria-label={t("unitCost")}
                          type="number"
                          min="0.01"
                          inputMode="decimal"
                          step="0.01"
                          value={item.unitCost}
                          onChange={(event) => updateItem(item.key, { unitCost: event.target.value })}
                        />
                        {hasMargin ? (
                          <p className={cn("mt-0.5 whitespace-nowrap text-[0.625rem]", isNegativeMargin ? "text-destructive" : "text-muted-foreground")}>
                            {isNegativeMargin ? t("purchaseRateAboveMrp") : t("marginHint", { percent: marginPercent ?? 0 })}
                          </p>
                        ) : null}
                        {costOutlier ? (
                          <div className="mt-0.5 flex flex-col gap-0.5 text-[0.625rem] font-medium text-warning">
                            <span>
                              {t(costOutlier.direction === "higher" ? "costOutlierHigh" : "costOutlierLow", {
                                percent: costOutlier.percent,
                                avg: formatCurrency(costOutlier.avg),
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateItem(item.key, { unitCost: costOutlier.avg.toFixed(2) })}
                              className="text-left font-semibold text-primary underline cursor-pointer"
                            >
                              Use avg (₹{costOutlier.avg.toFixed(2)})
                            </button>
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="p-2 text-right font-medium whitespace-nowrap">
                        {formatCurrency(lineTotal)}
                      </TableCell>
                      <TableCell className="p-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeItem(item.key)}
                          disabled={items.length === 1}
                          aria-label={tCommon("delete")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile: the table above gets cramped below md, so line items
              fall back to one stacked card per item instead. */}
          <div className="flex flex-col gap-3 lg:pointer-fine:hidden">
          {items.map((item, index) => (
            <div
              key={item.key}
              className="grid grid-cols-1 items-end gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2 md:grid-cols-4"
            >
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor={`${formId}-${index}-medicine`} className="text-xs">{t("medicine")}</Label>
                {!item.medicineId && item.pendingNewMedicine ? (
                  <div className="rounded-md border border-primary/40 bg-primary/5 px-2.5 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-primary">
                        {t("scan.newMedicineBadge", { name: item.pendingNewMedicine.name })}
                      </span>
                      <button
                        type="button"
                        className="shrink-0 underline text-muted-foreground hover:text-foreground"
                        onClick={() => updateItem(item.key, { pendingNewMedicine: undefined })}
                      >
                        {t("scan.linkExisting")}
                      </button>
                    </div>
                  </div>
                ) : (
                <SearchableMedicineSelect
                  id={`${formId}-${index}-medicine`}
                  medicines={medicineList}
                  value={item.medicineId}
                  onValueChange={(value) => {
                    if (value === NEW_MEDICINE_VALUE) {
                      setAddMedicineForKey(item.key);
                      return;
                    }
                    const selected = medicineList.find((m) => String(m.id) === value);
                    updateItem(item.key, {
                      medicineId: value ?? "",
                      // Pre-fill from the medicine's catalog rate; still editable below
                      // in case this specific invoice states a different rate.
                      gstPercent: selected ? String(selected.gst_percent) : item.gstPercent,
                    });
                  }}
                  placeholder={t("selectMedicine")}
                  searchPlaceholder={t("searchMedicinePlaceholder")}
                  noResultsText={t("noMedicinesFound")}
                  extraOption={{
                    value: NEW_MEDICINE_VALUE,
                    label: (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        {t("addNewMedicine")}
                      </>
                    ),
                  }}
                />
                )}
                {item.scanFlag ? (
                  <span className="text-[0.6875rem] font-medium text-amber-700 dark:text-amber-300">{item.scanFlag}</span>
                ) : null}
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-batchNo`} className="text-xs">{t("batchNo")}</Label>
                <Input
                  id={`${formId}-${index}-batchNo`}
                  autoComplete="off"
                  value={item.batchNo}
                  onChange={(event) => updateItem(item.key, { batchNo: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-expiryDate`} className="text-xs">{t("expiryDate")}</Label>
                <Input
                  id={`${formId}-${index}-expiryDate`}
                  type="date"
                  min={editingPurchase ? undefined : getLocalToday()}
                  value={item.expiryDate}
                  required
                  onChange={(event) => updateItem(item.key, { expiryDate: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-mrp`} className="text-xs">MRP</Label>
                <Input
                  id={`${formId}-${index}-mrp`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.mrp}
                  onChange={(event) => updateItem(item.key, { mrp: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-gstPercent`} className="text-xs">GST %</Label>
                <Select
                  value={item.gstPercent}
                  onValueChange={(value) => updateItem(item.key, { gstPercent: value ?? "" })}
                >
                  <SelectTrigger id={`${formId}-${index}-gstPercent`}>
                    <SelectValue placeholder="GST %">
                      {(value: string | null) => (value ? `${value}%` : "GST %")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {GST_SLABS.map((slab) => (
                      <SelectItem key={slab} value={slab}>
                        {slab}%
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {renderGstSyncHint(item)}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1">
                  <Label htmlFor={`${formId}-${index}-quantity`} className="text-xs">{t("quantity")}</Label>
                  <div className="flex items-center gap-1.5">
                    {getMedicineUnitLabel(item.medicineId) ? (
                      <span className="truncate text-[0.625rem] text-muted-foreground">
                        {getMedicineUnitLabel(item.medicineId)}
                      </span>
                    ) : null}
                    <BoxCostCalculator
                      medicine={medicineList.find((m) => String(m.id) === item.medicineId)}
                      onApply={(quantity, unitCost) => updateItem(item.key, { quantity, unitCost })}
                      t={t}
                    />
                  </div>
                </div>
                <Input
                  id={`${formId}-${index}-quantity`}
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={item.quantity}
                  onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-freeQuantity`} className="text-xs">Free Qty</Label>
                <Input
                  id={`${formId}-${index}-freeQuantity`}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={item.freeQuantity}
                  onChange={(event) => updateItem(item.key, { freeQuantity: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-discountPercent`} className="text-xs">Dis %</Label>
                <Input
                  id={`${formId}-${index}-discountPercent`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={item.discountPercent}
                  onChange={(event) => updateItem(item.key, { discountPercent: event.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${formId}-${index}-schemePercent`} className="text-xs">Sch %</Label>
                <Input
                  id={`${formId}-${index}-schemePercent`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={item.schemePercent}
                  onChange={(event) => updateItem(item.key, { schemePercent: event.target.value })}
                />
              </div>

              <div className="flex items-end gap-2">
                <div className="flex flex-1 flex-col gap-1">
                  <Label htmlFor={`${formId}-${index}-unitCost`} className="text-xs">{t("unitCost")}</Label>
                  <Input
                    id={`${formId}-${index}-unitCost`}
                    type="number"
                    min="0.01"
                    inputMode="decimal"
                    step="0.01"
                    value={item.unitCost}
                    onChange={(event) => updateItem(item.key, { unitCost: event.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeItem(item.key)}
                  disabled={items.length === 1}
                  aria-label={tCommon("delete")}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              {(() => {
                const mrpNum = Number(item.mrp);
                const unitCostNum = Number(item.unitCost);
                if (!(mrpNum > 0 && unitCostNum > 0)) return null;
                const isNegative = unitCostNum > mrpNum;
                const percent = Math.round(((mrpNum - unitCostNum) / mrpNum) * 1000) / 10;
                return (
                  <p className={`sm:col-span-2 text-xs ${isNegative ? "text-destructive" : "text-muted-foreground"}`}>
                    {isNegative ? t("purchaseRateAboveMrp") : t("marginHint", { percent })}
                  </p>
                );
              })()}

              {(() => {
                const costOutlier = getCostOutlierWarning(
                  medicineList.find((m) => String(m.id) === item.medicineId),
                  Number(item.unitCost),
                );
                if (!costOutlier) return null;
                return (
                  <p className="sm:col-span-2 text-xs font-medium text-warning">
                    {t(costOutlier.direction === "higher" ? "costOutlierHigh" : "costOutlierLow", {
                      percent: costOutlier.percent,
                      avg: formatCurrency(costOutlier.avg),
                    })}
                  </p>
                );
              })()}

              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs text-muted-foreground">{t("lineTotal")}</span>
                <span className="text-sm font-medium">
                  {/* Gross (rate × qty) — matches the distributor invoice's own
                      "Amount" column; Dis %/Sch % apply to the invoice total below,
                      not this per-line figure. See matching comment in the desktop
                      table's lineTotal for the full reasoning. */}
                  {formatCurrency((Number(item.quantity) || 0) * (Number(item.unitCost) || 0))}
                </span>
              </div>
            </div>
          ))}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setItems((prev) => [...prev, emptyItem()])}
            className="self-start"
          >
            {t("addItem")}
          </Button>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {t(error)}
          </p>
        ) : null}

        <div className="flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          {/* Money boxes never shrink: on a narrow page they wrap to the next row with the full amount readable. */}
          <div className="flex flex-col gap-1 text-sm sm:max-lg:w-full">
            <div className="flex justify-between gap-6 text-muted-foreground">
              <span>{t("subtotal")}</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between gap-6 text-muted-foreground">
              <span>{t("gst")}</span>
              <span>{formatCurrency(gstTotal)}</span>
            </div>
            <div className="font-heading text-lg font-bold">
              {t("total")}: {formatCurrency(total)}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:min-w-40 sm:flex-1 lg:max-w-56">
            <Label htmlFor="amountPaid" className="text-xs">
              {t("amountPaid")}
            </Label>
            <Input
              id="amountPaid"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={amountPaidTouched ? amountPaid : total.toFixed(2)}
              onChange={(event) => {
                setAmountPaidTouched(true);
                setAmountPaid(event.target.value);
              }}
            />
            {outstanding > 0 ? (
              <p className="text-xs font-medium text-warning">
                {t("outstandingToStockist")}: {formatCurrency(outstanding)}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 sm:min-w-36 sm:flex-1 lg:max-w-44">
            <Label htmlFor="purchasePaymentMode" className="text-xs">
              {t("paidBy")}
            </Label>
            <select
              id="purchasePaymentMode"
              value={paymentMode}
              onChange={(event) => setPaymentMode(event.target.value as "cash" | "upi" | "bank" | "other")}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="cash">{t("paidByCash")}</option>
              <option value="upi">{t("paidByUpi")}</option>
              <option value="bank">{t("paidByBank")}</option>
              <option value="other">{t("paidByOther")}</option>
            </select>
          </div>

          <Button type="submit" className="w-full sm:w-auto" disabled={isPending} loading={isPending}>
            {isPending
              ? tCommon("loading")
              : editingPurchase
                ? t("updatePurchase")
                : t("savePurchase")}
          </Button>
        </div>
      </form>

      <MedicineFormDialog
        open={addMedicineForKey !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAddMedicineForKey(null);
            setScanContext(null);
          }
        }}
        initialBarcode={scanContext?.barcode}
        onCreated={handleMedicineCreated}
      />
      <SupplierFormDialog
        open={addSupplierOpen}
        onOpenChange={setAddSupplierOpen}
        onCreated={handleSupplierCreated}
      />
    </>
  );
}
