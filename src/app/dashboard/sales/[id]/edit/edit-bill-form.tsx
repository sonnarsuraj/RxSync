"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Minus, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";
import { computeBillTotals, formatYmd, todayIst } from "@/lib/sale-edit";
import { editSale } from "@/lib/actions/sale-edit";

export type EditableLine = {
  saleItemId: number | null;
  medicineId: number;
  batchId: number;
  medicineName: string;
  unitLabel: string | null;
  prescriptionRequired: boolean;
  batchNo: string;
  expiryDate: string;
  /** Batch stock right now, NOT counting this bill's own units. */
  stockOnHand: number;
  unitPrice: number;
  gstPercent: number;
  mrp: number;
  quantity: number;
  freeQuantity: number;
  discountPercent: number;
};

export type EditableSale = {
  id: number;
  storeId: number;
  saleNumber: string;
  saleDate: string;
  updatedAt: string;
  total: number;
  amountPaid: number;
  discountAmount: number;
  customerId: number | null;
  customerName: string | null;
  prescriptionNote: string | null;
  deadline: string;
  lines: EditableLine[];
};

type BatchOption = { id: number; batch_no: string; expiry_date: string; quantity_on_hand: number; mrp: number | null };

type Line = EditableLine & {
  key: string;
  original: { quantity: number; freeQuantity: number; discountPercent: number } | null;
  removed: boolean;
  qtyText: string;
  freeText: string;
  discText: string;
  /** The rate being typed (starts at the billed price for an existing line, the medicine's price for a new one). */
  rateText: string;
  batchOptions?: BatchOption[];
  /** New lines only: the medicine's own price, before any MRP cap (the start rate when the batch changes). */
  listPrice?: number;
};

type SearchResult = {
  id: number;
  name: string;
  unit_label: string | null;
  selling_price: number;
  gst_percent: number;
  prescription_required: boolean;
  medicine_batches: BatchOption[] | null;
};

type PaymentChoice = "collect" | "udhaar" | "refund" | "advance";

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** A rate never above the batch MRP (MRP 0 / unknown = no cap), as the counter and edit_sale enforce. */
function capAtMrp(price: number, mrp: number) {
  return mrp > 0 && price > mrp ? mrp : price;
}

function toInt(text: string) {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;
}

function toNum(text: string) {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  // At most 2 decimals: the database keeps paise / 2-decimal percentages, and
  // computeBillTotals' exact math assumes it.
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? Number(trimmed) : NaN;
}

export function EditBillForm({ sale }: { sale: EditableSale }) {
  const t = useTranslations("EditBill");
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const today = todayIst();

  const [lines, setLines] = useState<Line[]>(() =>
    sale.lines.map((line) => ({
      ...line,
      key: `item-${line.saleItemId}`,
      original: { quantity: line.quantity, freeQuantity: line.freeQuantity, discountPercent: line.discountPercent },
      removed: false,
      qtyText: String(line.quantity),
      freeText: String(line.freeQuantity),
      discText: String(line.discountPercent),
      rateText: String(line.unitPrice),
    })),
  );
  const [discountText, setDiscountText] = useState(String(sale.discountAmount));
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [prescriptionNote, setPrescriptionNote] = useState("");
  const [isPending, startTransition] = useTransition();

  // ---- parsed lines + validation -------------------------------------------------
  const parsed = lines.map((line) => ({
    line,
    quantity: toInt(line.qtyText),
    freeQuantity: toInt(line.freeText || "0"),
    discountPercent: toNum(line.discText),
    // The rate to bill. line.unitPrice stays the starting price, so "changed" = rate !== line.unitPrice.
    rate: toNum(line.rateText),
  }));
  const rateChanged = (p: { line: Line; rate: number }) => Number.isFinite(p.rate) && round2(p.rate) !== round2(p.line.unitPrice);

  // Units this bill already holds per batch go back to stock first (same as
  // edit_sale step 1), so the real ceiling per batch is stock + those units.
  const ownUnitsByBatch = new Map<number, number>();
  for (const line of lines) {
    if (line.original) {
      ownUnitsByBatch.set(line.batchId, (ownUnitsByBatch.get(line.batchId) ?? 0) + line.original.quantity + line.original.freeQuantity);
    }
  }
  const stockByBatch = new Map<number, number>();
  for (const line of lines) stockByBatch.set(line.batchId, line.stockOnHand);
  const usedByBatch = new Map<number, number>();
  for (const p of parsed) {
    if (p.line.removed || !Number.isFinite(p.quantity) || !Number.isFinite(p.freeQuantity)) continue;
    usedByBatch.set(p.line.batchId, (usedByBatch.get(p.line.batchId) ?? 0) + p.quantity + p.freeQuantity);
  }
  const capByBatch = (batchId: number) => (stockByBatch.get(batchId) ?? 0) + (ownUnitsByBatch.get(batchId) ?? 0);

  const lineIssues = new Map<string, string>();
  for (const p of parsed) {
    if (p.line.removed) continue;
    const { line } = p;
    if (!Number.isFinite(p.quantity) || p.quantity < 1 || !Number.isFinite(p.freeQuantity) || !Number.isFinite(p.discountPercent) || p.discountPercent > 100) {
      lineIssues.set(line.key, t("warnings.invalidLine"));
      continue;
    }
    if (!Number.isFinite(p.rate) || p.rate <= 0) {
      lineIssues.set(line.key, t("warnings.invalidRate"));
      continue;
    }
    const units = p.quantity + p.freeQuantity;
    const originalUnits = line.original ? line.original.quantity + line.original.freeQuantity : 0;
    if (line.expiryDate && line.expiryDate < today && units > originalUnits) {
      lineIssues.set(line.key, t("warnings.expiredExtra"));
      continue;
    }
    if ((usedByBatch.get(line.batchId) ?? 0) > capByBatch(line.batchId)) {
      lineIssues.set(line.key, t("warnings.overStock", { count: capByBatch(line.batchId) }));
      continue;
    }
    // A new line, or a rate changed here, can't go above the MRP (an existing line's is the MRP it was billed with).
    if ((!line.original || rateChanged(p)) && line.mrp > 0 && p.rate > line.mrp) {
      lineIssues.set(line.key, t("warnings.aboveMrp", { price: formatCurrency(p.rate), mrp: formatCurrency(line.mrp) }));
    }
  }

  const activeParsed = parsed.filter((p) => !p.line.removed);
  const linesValid = activeParsed.length > 0 && lineIssues.size === 0;

  // ---- totals -------------------------------------------------------------------
  const discountAmount = toNum(discountText);
  const totals = computeBillTotals(
    linesValid
      ? activeParsed.map((p) => ({
          quantity: p.quantity,
          unitPrice: p.rate,
          discountPercent: p.discountPercent,
          gstPercent: p.line.gstPercent,
        }))
      : [],
    Number.isFinite(discountAmount) ? discountAmount : 0,
  );
  const discountValid = Number.isFinite(discountAmount) && discountAmount >= 0 && discountAmount <= totals.gross;
  const originalGross = sale.total + sale.discountAmount;
  const originalDiscountPercent = originalGross > 0 ? (sale.discountAmount / originalGross) * 100 : 0;
  const sameDiscountPercentAmount = round2((totals.gross * originalDiscountPercent) / 100);

  // ---- payment ------------------------------------------------------------------
  const hasCustomer = sale.customerId !== null;
  const newTotal = totals.total;
  const totalDiff = round2(newTotal - sale.total);
  const excessPaid = round2(sale.amountPaid - newTotal);

  const paymentOptions: PaymentChoice[] =
    excessPaid > 0
      ? hasCustomer
        ? ["refund", "advance"]
        : ["refund"]
      : totalDiff > 0
        ? hasCustomer
          ? ["collect", "udhaar"]
          : ["collect"]
        : [];
  const defaultChoice: PaymentChoice | null =
    paymentOptions.length === 0
      ? null
      : excessPaid > 0
        ? "refund"
        : hasCustomer && sale.amountPaid < sale.total
          ? "udhaar"
          : "collect";
  const choice = paymentChoice && paymentOptions.includes(paymentChoice) ? paymentChoice : defaultChoice;

  let newAmountPaid = sale.amountPaid;
  let paymentAmount = 0;
  if (choice === "refund") {
    newAmountPaid = newTotal;
    paymentAmount = excessPaid;
  } else if (choice === "advance") {
    newAmountPaid = sale.amountPaid;
    paymentAmount = excessPaid;
  } else if (choice === "collect") {
    newAmountPaid = round2(Math.min(newTotal, sale.amountPaid + totalDiff));
    paymentAmount = round2(newAmountPaid - sale.amountPaid);
  } else if (choice === "udhaar") {
    newAmountPaid = sale.amountPaid;
    paymentAmount = totalDiff;
  }
  const udhaarBefore = round2(sale.total - sale.amountPaid);
  const udhaarAfter = round2(newTotal - newAmountPaid);

  // ---- dirty check --------------------------------------------------------------
  const changedLines = parsed.filter((p) => {
    if (!p.line.original) return !p.line.removed;
    if (p.line.removed) return true;
    return (
      p.quantity !== p.line.original.quantity ||
      p.freeQuantity !== p.line.original.freeQuantity ||
      p.discountPercent !== p.line.original.discountPercent ||
      rateChanged(p)
    );
  });
  const isDirty =
    changedLines.length > 0 ||
    (Number.isFinite(discountAmount) && round2(discountAmount) !== round2(sale.discountAmount));

  const needsPrescription =
    activeParsed.some((p) => p.line.prescriptionRequired) && !(sale.prescriptionNote ?? "").trim();

  let blocker: string | null = null;
  if (activeParsed.length === 0) blocker = t("warnings.noLines");
  else if (!linesValid) blocker = t("warnings.invalidLine");
  else if (!discountValid) blocker = t("warnings.discountTooHigh");
  else if (!isDirty) blocker = t("warnings.nothingChanged");

  // ---- line editing ------------------------------------------------------------
  function updateLine(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function stepQty(line: Line, delta: number) {
    const current = toInt(line.qtyText);
    const next = Math.max(1, (Number.isFinite(current) ? current : 1) + delta);
    updateLine(line.key, { qtyText: String(next) });
  }

  function removeLine(line: Line) {
    if (line.original) updateLine(line.key, { removed: true });
    else setLines((prev) => prev.filter((row) => row.key !== line.key));
  }

  function switchNewLineBatch(line: Line, batchId: number) {
    const target = line.batchOptions?.find((b) => b.id === batchId);
    if (!target) return;
    const mrp = Number(target.mrp ?? 0);
    const rate = toNum(line.rateText);
    // Same as the counter: the starting rate is the medicine's price capped at THIS batch's MRP (so moving to a batch
    // with a higher MRP brings it back up). A rate the user typed is kept unless it is above the new MRP.
    const start = capAtMrp(line.listPrice ?? line.unitPrice, mrp);
    const untouched = !Number.isFinite(rate) || round2(rate) === round2(line.unitPrice);
    updateLine(line.key, {
      batchId: target.id,
      batchNo: target.batch_no,
      expiryDate: target.expiry_date,
      stockOnHand: target.quantity_on_hand,
      mrp,
      unitPrice: start,
      ...(untouched ? { rateText: String(start) } : capAtMrp(rate, mrp) !== rate ? { rateText: String(mrp) } : {}),
    });
  }

  // ---- medicine search ----------------------------------------------------------
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  // Unique key for lines added during this edit (a counter, not Date.now(), to stay render-pure).
  const lineSeq = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Commas/parens would break the PostgREST or() filter.
    const term = query.trim().replace(/[,()%]/g, " ").trim();
    if (!term) {
      queueMicrotask(() => {
        setResults([]);
        setSearching(false);
      });
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      const { data } = await supabase
        .from("medicines")
        .select("id, name, unit_label, selling_price, gst_percent, prescription_required, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
        .eq("is_active", true)
        .eq("store_id", sale.storeId)
        .or(`name.ilike.%${term}%,barcode.ilike.%${term}%,generic_name.ilike.%${term}%`)
        .limit(10)
        .returns<SearchResult[]>();
      setResults(data ?? []);
      setSearching(false);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, supabase, sale.storeId]);

  function addMedicine(medicine: SearchResult) {
    // FEFO: earliest-expiring unexpired batch with stock, same as billing.
    const batches = (medicine.medicine_batches ?? [])
      .filter((b) => b.quantity_on_hand > 0 && b.expiry_date >= today)
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
    const batch = batches[0];
    if (!batch) {
      toast.error(t("outOfStock", { name: medicine.name }));
      return;
    }
    const existing = lines.find((line) => !line.removed && line.batchId === batch.id);
    const newKey = `new-${medicine.id}-${batch.id}-${++lineSeq.current}`;
    if (existing) {
      stepQty(existing, 1);
    } else {
      setLines((prev) => [
        ...prev,
        {
          saleItemId: null,
          medicineId: medicine.id,
          batchId: batch.id,
          medicineName: medicine.name,
          unitLabel: medicine.unit_label,
          prescriptionRequired: medicine.prescription_required,
          batchNo: batch.batch_no,
          expiryDate: batch.expiry_date,
          stockOnHand: batch.quantity_on_hand,
          // Starts at the medicine's price, but never above this batch's MRP (as on the counter).
          unitPrice: capAtMrp(Number(medicine.selling_price), Number(batch.mrp ?? 0)),
          gstPercent: Number(medicine.gst_percent),
          mrp: Number(batch.mrp ?? 0),
          quantity: 1,
          freeQuantity: 0,
          discountPercent: 0,
          key: newKey,
          original: null,
          removed: false,
          qtyText: "1",
          freeText: "0",
          discText: "0",
          rateText: String(capAtMrp(Number(medicine.selling_price), Number(batch.mrp ?? 0))),
          batchOptions: batches,
          listPrice: Number(medicine.selling_price),
        },
      ]);
    }
    setQuery("");
    setResults([]);
    // The search box is now above the lines but the new line lands at the bottom: bring the
    // line that was just added (or bumped) into view so it is obvious something happened.
    const targetKey = existing ? existing.key : newKey;
    window.setTimeout(() => {
      document.getElementById(`bill-line-${targetKey}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  }

  // ---- submit -------------------------------------------------------------------
  function submit() {
    if (!reason.trim()) {
      toast.error(t("errors.reasonRequired"));
      return;
    }
    if (needsPrescription && !prescriptionNote.trim()) {
      toast.error(t("errors.prescriptionRequired"));
      return;
    }
    startTransition(async () => {
      const result = await editSale({
        saleId: sale.id,
        expectedUpdatedAt: sale.updatedAt,
        items: activeParsed.map((p) => ({
          saleItemId: p.line.saleItemId,
          medicineId: p.line.medicineId,
          batchId: p.line.batchId,
          quantity: p.quantity,
          freeQuantity: p.freeQuantity,
          discountPercent: p.discountPercent,
          // An existing line sends its rate only when changed here (otherwise edit_sale keeps the billed price).
          // A new line always sends it: edit_sale's default is the medicine's price, which may be above the
          // batch MRP (the form starts the line at the MRP-capped rate).
          ...(!p.line.original || rateChanged(p) ? { unitPrice: round2(p.rate) } : {}),
        })),
        discountAmount: round2(discountAmount),
        amountPaid: round2(newAmountPaid),
        reason: reason.trim(),
        prescriptionNote: prescriptionNote.trim() || undefined,
      });
      if (result.error) {
        toast.error(t(`errors.${result.error}`));
        // Form state was seeded from the old bill; a soft refresh would keep
        // it, so reload fully and make the user start from the current bill.
        if (result.error === "staleBill") setTimeout(() => window.location.reload(), 1500);
        return;
      }
      toast.success(t("success"));
      router.push(`/dashboard/sales/${sale.id}/invoice`);
      router.refresh();
    });
  }

  const stockMoves = parsed
    .map((p) => {
      const before = p.line.original ? p.line.original.quantity + p.line.original.freeQuantity : 0;
      const after = p.line.removed || !Number.isFinite(p.quantity) ? 0 : p.quantity + (Number.isFinite(p.freeQuantity) ? p.freeQuantity : 0);
      return { line: p.line, delta: after - before };
    })
    .filter((move) => move.delta !== 0);

  const paymentLabel =
    choice === "collect"
      ? t("choiceCollect", { amount: formatCurrency(paymentAmount) })
      : choice === "udhaar"
        ? t("choiceUdhaar", { amount: formatCurrency(paymentAmount) })
        : choice === "refund"
          ? t("choiceRefund", { amount: formatCurrency(paymentAmount) })
          : choice === "advance"
            ? t("choiceAdvance", { amount: formatCurrency(paymentAmount) })
            : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      {/* Lines */}
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {t("deadlineHint", { date: formatYmd(sale.deadline) })}
        </p>

        {/* Add medicine: first, so it is the first thing reachable on a phone. */}
        <div className="rounded-xl border border-dashed border-border bg-card p-3">
          <Label htmlFor="edit-bill-search" className="text-xs">{t("addMedicine")}</Label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="edit-bill-search"
              className="pl-9"
              placeholder={t("searchPlaceholder")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </div>
          {query.trim() ? (
            <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-border">
              {searching ? (
                <p className="p-3 text-sm text-muted-foreground">{t("searching")}</p>
              ) : results.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">{t("noResults")}</p>
              ) : (
                results.map((medicine) => {
                  const stock = (medicine.medicine_batches ?? [])
                    .filter((b) => b.expiry_date >= today)
                    .reduce((sum, b) => sum + b.quantity_on_hand, 0);
                  return (
                    <button
                      key={medicine.id}
                      type="button"
                      onClick={() => addMedicine(medicine)}
                      className="flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                    >
                      <span className="min-w-0 truncate font-medium">{medicine.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatCurrency(Number(medicine.selling_price))} · {t("inStock", { count: stock })}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>

        {lines.map((line) => {
          const p = parsed.find((row) => row.line.key === line.key)!;
          const issue = lineIssues.get(line.key);
          const lineAmount =
            Number.isFinite(p.quantity) && Number.isFinite(p.discountPercent)
              ? round2(p.quantity * (Number.isFinite(p.rate) ? p.rate : line.unitPrice) * (1 - p.discountPercent / 100))
              : null;
          const changed =
            line.original &&
            !line.removed &&
            (p.quantity !== line.original.quantity ||
              p.freeQuantity !== line.original.freeQuantity ||
              p.discountPercent !== line.original.discountPercent ||
              rateChanged(p));

          return (
            <div
              key={line.key}
              id={`bill-line-${line.key}`}
              className={cn(
                "scroll-mt-4 rounded-xl border bg-card p-3 shadow-sm",
                line.removed && "opacity-60",
                issue ? "border-destructive" : changed || !line.original ? "border-primary" : "border-border",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={cn("font-semibold leading-snug", line.removed && "line-through")}>
                    {line.medicineName}
                    {!line.original ? (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[0.625rem] font-semibold uppercase text-primary">
                        {t("newLine")}
                      </span>
                    ) : null}
                    {line.removed ? (
                      <span className="ml-2 rounded bg-destructive/10 px-1.5 py-0.5 text-[0.625rem] font-semibold uppercase text-destructive">
                        {t("removedLine")}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("batch")} {line.batchNo} · {t("exp")} {line.expiryDate ? formatYmd(line.expiryDate) : "—"} · GST {line.gstPercent}%
                    {line.mrp > 0 ? ` · MRP ${formatCurrency(line.mrp)}` : ""}
                  </p>
                </div>
                {line.removed ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => updateLine(line.key, { removed: false })}>
                    <Undo2 className="h-4 w-4" /> {t("undoRemove")}
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => removeLine(line)}>
                    <Trash2 className="h-4 w-4" /> {t("remove")}
                  </Button>
                )}
              </div>

              {!line.removed ? (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">{t("qty")}</Label>
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9" onClick={() => stepQty(line, -1)} aria-label="-1">
                        <Minus className="h-4 w-4" />
                      </Button>
                      <Input
                        inputMode="numeric"
                        className="h-9 w-16 text-center"
                        value={line.qtyText}
                        onChange={(event) => updateLine(line.key, { qtyText: event.target.value })}
                      />
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9" onClick={() => stepQty(line, 1)} aria-label="+1">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("free")}</Label>
                    <Input
                      inputMode="numeric"
                      className="h-9 w-16 text-center"
                      value={line.freeText}
                      onChange={(event) => updateLine(line.key, { freeText: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("rate")} ₹</Label>
                    <Input
                      inputMode="decimal"
                      className={cn("h-9 w-24 text-center tabular-nums", rateChanged(p) && "border-primary/60 bg-primary/5 font-semibold")}
                      value={line.rateText}
                      aria-label={`${t("rate")} — ${line.medicineName}`}
                      onChange={(event) => updateLine(line.key, { rateText: event.target.value })}
                    />
                    {rateChanged(p) ? (
                      <p className="text-[0.625rem] text-muted-foreground tabular-nums">
                        {t("rateWas", { price: formatCurrency(line.unitPrice) })} ·{" "}
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => updateLine(line.key, { rateText: String(line.unitPrice) })}>
                          {t("rateReset")}
                        </button>
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("discPercent")}</Label>
                    <Input
                      inputMode="decimal"
                      className="h-9 w-20 text-center"
                      value={line.discText}
                      onChange={(event) => updateLine(line.key, { discText: event.target.value })}
                    />
                  </div>
                  {!line.original && line.batchOptions && line.batchOptions.length > 1 ? (
                    <div className="space-y-1">
                      <Label className="text-xs">{t("batch")}</Label>
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={line.batchId}
                        onChange={(event) => switchNewLineBatch(line, Number(event.target.value))}
                      >
                        {line.batchOptions.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.batch_no} · {formatYmd(b.expiry_date)} · {b.quantity_on_hand}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div className="ml-auto text-right">
                    <p className="text-[0.6875rem] text-muted-foreground">
                      {t("inStock", { count: capByBatch(line.batchId) })}
                    </p>
                    <p className="font-semibold">{lineAmount === null ? "—" : formatCurrency(lineAmount)}</p>
                    {line.original && changed ? (
                      <p className="text-[0.6875rem] text-muted-foreground">
                        {t("wasQty", { qty: line.original.quantity, free: line.original.freeQuantity })}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {issue && !line.removed ? (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {issue}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Summary + payment */}
      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <div className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm shadow-sm">
          <p className="font-semibold">{t("summaryTitle")}</p>
          <div className="flex justify-between text-muted-foreground">
            <span>{t("taxableValue")}</span>
            <span>{formatCurrency(totals.taxable)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>{t("gst")}</span>
            <span>{formatCurrency(totals.tax)}</span>
          </div>
          <div className="space-y-1">
            <Label htmlFor="edit-bill-discount" className="text-xs">{t("billDiscount")}</Label>
            <Input
              id="edit-bill-discount"
              inputMode="decimal"
              value={discountText}
              onChange={(event) => setDiscountText(event.target.value)}
            />
            {!discountValid && Number.isFinite(discountAmount) && totals.gross > 0 ? (
              <button type="button" className="text-xs font-medium text-destructive underline" onClick={() => setDiscountText(String(totals.gross))}>
                {t("capDiscount", { amount: formatCurrency(totals.gross) })}
              </button>
            ) : null}
            {sale.discountAmount > 0 && linesValid && round2(discountAmount) !== sameDiscountPercentAmount ? (
              <button
                type="button"
                className="block text-xs font-medium text-primary underline"
                onClick={() => setDiscountText(String(sameDiscountPercentAmount))}
              >
                {t("keepSameDiscountPercent", {
                  percent: round2(originalDiscountPercent),
                  amount: formatCurrency(sameDiscountPercentAmount),
                })}
              </button>
            ) : null}
          </div>
          <div className="flex items-baseline justify-between border-t border-border pt-2">
            <span className="font-semibold">{t("newTotal")}</span>
            <span className="text-right">
              <span className="block text-lg font-bold">{formatCurrency(newTotal)}</span>
              <span className={cn("block text-xs", totalDiff < 0 ? "text-success" : totalDiff > 0 ? "text-destructive" : "text-muted-foreground")}>
                {t("oldTotal", { amount: formatCurrency(sale.total) })}
                {totalDiff !== 0 ? ` (${totalDiff > 0 ? "+" : "−"}${formatCurrency(Math.abs(totalDiff))})` : ""}
              </span>
            </span>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm shadow-sm">
          <p className="font-semibold">{t("paymentTitle")}</p>
          <p className="text-xs text-muted-foreground">
            {sale.customerName ?? t("walkIn")}
          </p>
          <div className="flex justify-between text-muted-foreground">
            <span>{t("paidBefore")}</span>
            <span>{formatCurrency(sale.amountPaid)}</span>
          </div>

          {paymentOptions.length > 0 ? (
            <div className="space-y-1.5">
              {paymentOptions.map((option) => {
                const amount = option === "refund" || option === "advance" ? excessPaid : totalDiff;
                const collectAmount = round2(Math.min(newTotal, sale.amountPaid + totalDiff) - sale.amountPaid);
                const label =
                  option === "collect"
                    ? t("choiceCollect", { amount: formatCurrency(collectAmount) })
                    : option === "udhaar"
                      ? t("choiceUdhaar", { amount: formatCurrency(amount) })
                      : option === "refund"
                        ? t("choiceRefund", { amount: formatCurrency(amount) })
                        : t("choiceAdvance", { amount: formatCurrency(amount) });
                return (
                  <label
                    key={option}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2",
                      choice === option ? "border-primary bg-primary/5" : "border-border",
                    )}
                  >
                    <input
                      type="radio"
                      name="edit-bill-payment"
                      checked={choice === option}
                      onChange={() => setPaymentChoice(option)}
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
              {!hasCustomer ? <p className="text-xs text-muted-foreground">{t("udhaarNeedsCustomer")}</p> : null}
            </div>
          ) : totalDiff < 0 && udhaarBefore > 0 ? (
            <p className="text-xs text-success">{t("reducesUdhaar", { amount: formatCurrency(Math.abs(totalDiff)) })}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("noPaymentChange")}</p>
          )}

          <div className="flex justify-between border-t border-border pt-2">
            <span>{t("paidAfter")}</span>
            <span className="font-semibold">{formatCurrency(newAmountPaid)}</span>
          </div>
          {hasCustomer ? (
            <div className="flex justify-between text-muted-foreground">
              <span>{t("udhaarOnBill")}</span>
              <span>
                {formatCurrency(udhaarBefore)} → {formatCurrency(udhaarAfter)}
              </span>
            </div>
          ) : null}
        </div>

        {blocker ? <p className="text-xs font-medium text-muted-foreground">{blocker}</p> : null}
        <Button type="button" className="w-full" disabled={!!blocker} onClick={() => setReviewOpen(true)}>
          {t("review")}
        </Button>
      </div>

      {/* Phones and tablets: the summary + Review button sit at the very bottom of a long list,
          so keep the new total and the Review button in reach while scrolling. lg and up already
          has the sticky summary column. bottom-14 clears the phone bottom nav. */}
      <div className="sticky bottom-14 z-30 flex items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-md sm:bottom-2 lg:hidden">
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{t("newTotal")}</p>
          <p className="truncate text-base font-bold">{formatCurrency(newTotal)}</p>
        </div>
        <Button type="button" className="shrink-0" disabled={!!blocker} onClick={() => setReviewOpen(true)}>
          {t("review")}
        </Button>
      </div>

      <Dialog open={reviewOpen} onOpenChange={(open) => !isPending && setReviewOpen(open)}>
        <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 p-0 sm:max-w-xl">
          <DialogHeader className="shrink-0 border-b bg-card p-5">
            <DialogTitle>{t("reviewTitle", { billNo: sale.saleNumber })}</DialogTitle>
            <DialogDescription>
              {t("totalChange", { from: formatCurrency(sale.total), to: formatCurrency(newTotal) })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
            <ul className="space-y-1.5">
              {stockMoves.map(({ line, delta }) => (
                <li key={line.key} className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="font-medium">{line.medicineName}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      ({!line.original ? t("added") : line.removed ? t("removed") : t("changed")} · {line.batchNo})
                    </span>
                  </span>
                  <span className={cn("shrink-0 text-xs font-semibold", delta < 0 ? "text-success" : "text-destructive")}>
                    {delta < 0 ? t("stockBack", { count: -delta }) : t("stockOut", { count: delta })}
                  </span>
                </li>
              ))}
              {stockMoves.length === 0 ? <li className="text-muted-foreground">{t("noStockChange")}</li> : null}
            </ul>

            {paymentLabel ? (
              <p className="rounded-md border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-3 py-2 font-medium">{paymentLabel}</p>
            ) : null}

            {needsPrescription ? (
              <div className="space-y-1">
                <Label htmlFor="edit-bill-rx">{t("prescriptionLabel")}</Label>
                <Input id="edit-bill-rx" value={prescriptionNote} onChange={(event) => setPrescriptionNote(event.target.value)} maxLength={500} />
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="edit-bill-reason">{t("reasonLabel")}</Label>
              <Textarea
                id="edit-bill-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={t("reasonPlaceholder")}
                maxLength={300}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t bg-card p-4">
            <Button type="button" variant="outline" disabled={isPending} onClick={() => setReviewOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={isPending || !reason.trim()} onClick={submit}>
              {isPending ? t("saving") : t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
