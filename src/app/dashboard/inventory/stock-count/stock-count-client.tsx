"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ClipboardCheck, ScanLine, Search, Trash2 } from "lucide-react";
import { BarcodeScannerDialog } from "@/components/barcode-scanner-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useIsMobileDevice } from "@/hooks/use-is-mobile-device";
import { adjustStock } from "@/lib/actions/stock-adjustments";
import { looksLikeBarcode, parseScan, scanMatchesBarcode } from "@/lib/barcode-match";
import { scanFeedback } from "@/lib/scan-feedback";
import { cn, formatDate } from "@/lib/utils";

export type CountBatch = { id: number; batch_no: string; expiry_date: string; quantity_on_hand: number };
export type CountMedicine = {
  id: number;
  name: string;
  barcode: string | null;
  unit_label: string;
  medicine_batches: CountBatch[];
};

type Diff = { medicine: CountMedicine; batch: CountBatch; counted: number; delta: number };

const draftKey = (storeId: number) => `rxsync_stock_count:${storeId}`;

export function StockCountClient({ storeId, medicines }: { storeId: number; medicines: CountMedicine[] }) {
  const t = useTranslations("StockCount");
  const router = useRouter();
  const isMobile = useIsMobileDevice();
  const [query, setQuery] = useState("");
  // Medicines being counted, newest first; counted text per batch id ("" = not counted yet).
  const [order, setOrder] = useState<number[]>([]);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [isApplying, startApply] = useTransition();
  const hydrated = useRef(false);

  const byId = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);

  // A count can take hours and be interrupted (phone call, shop rush): keep the draft in this browser.
  useEffect(() => {
    if (hydrated.current) return;
    queueMicrotask(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(draftKey(storeId)) ?? "null") as { order: number[]; counts: Record<number, string> } | null;
        if (saved) {
          setOrder(saved.order.filter((id) => byId.has(id)));
          setCounts(saved.counts ?? {});
        }
      } catch {
        // Unreadable draft: start fresh.
      }
      hydrated.current = true;
    });
  }, [storeId, byId]);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      if (order.length === 0) localStorage.removeItem(draftKey(storeId));
      else localStorage.setItem(draftKey(storeId), JSON.stringify({ order, counts }));
    } catch {
      // Storage full/blocked: the count just won't survive a reload.
    }
  }, [order, counts, storeId]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || looksLikeBarcode(query)) return [];
    return medicines.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 8);
  }, [medicines, query]);

  function addMedicine(medicine: CountMedicine) {
    setOrder((prev) => [medicine.id, ...prev.filter((id) => id !== medicine.id)]);
    setQuery("");
    // Put the cursor in the first batch's box so the next thing typed is the count.
    window.setTimeout(() => {
      document.getElementById(`count-${medicine.medicine_batches[0].id}`)?.focus();
    }, 60);
  }

  /** Returns whether the scan found a medicine (the camera list and the beep depend on it). */
  function handleScan(code: string): boolean {
    const info = parseScan(code);
    const found = medicines.find((m) => scanMatchesBarcode(info, m.barcode));
    if (!found) {
      scanFeedback("error");
      toast.error(t("notFound", { code: info.canonical }));
      return false;
    }
    scanFeedback("success");
    addMedicine(found);
    return true;
  }

  function submitSearch() {
    if (looksLikeBarcode(query)) {
      handleScan(query);
      setQuery("");
    } else if (matches[0]) {
      addMedicine(matches[0]);
    }
  }

  const diffs: Diff[] = useMemo(() => {
    const out: Diff[] = [];
    for (const id of order) {
      const medicine = byId.get(id);
      if (!medicine) continue;
      for (const batch of medicine.medicine_batches) {
        const raw = counts[batch.id];
        if (raw === undefined || raw.trim() === "") continue;
        const counted = Number(raw);
        if (!Number.isInteger(counted) || counted < 0) continue;
        const delta = counted - batch.quantity_on_hand;
        if (delta !== 0) out.push({ medicine, batch, counted, delta });
      }
    }
    return out;
  }, [order, counts, byId]);

  const countedLines = useMemo(
    () => Object.values(counts).filter((v) => v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= 0).length,
    [counts],
  );
  const shortage = diffs.filter((d) => d.delta < 0).reduce((s, d) => s - d.delta, 0);
  const surplus = diffs.filter((d) => d.delta > 0).reduce((s, d) => s + d.delta, 0);

  function clearAll() {
    setOrder([]);
    setCounts({});
  }

  function apply() {
    startApply(async () => {
      const note = t("adjustNote", { date: new Date().toLocaleDateString("en-IN") });
      let ok = 0;
      let failed = 0;
      const appliedBatchIds = new Set<number>();
      setProgress({ done: 0, total: diffs.length });
      for (const d of diffs) {
        const res = await adjustStock({
          medicineId: d.medicine.id,
          batchId: d.batch.id,
          quantityDelta: d.delta,
          reason: "correction",
          note,
          mrp: 0,
          purchasePrice: 0,
        });
        if (res.error) failed++;
        else {
          ok++;
          appliedBatchIds.add(d.batch.id);
        }
        setProgress({ done: ok + failed, total: diffs.length });
      }
      setProgress(null);
      if (ok > 0) toast.success(t("applied", { count: ok }));
      if (failed > 0) toast.error(t("applyFailed", { count: failed }));
      // Drop what was posted; anything that failed stays so it can be retried.
      setCounts((prev) => {
        const next = { ...prev };
        for (const id of appliedBatchIds) delete next[id];
        return next;
      });
      setReviewOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Search / scan */}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitSearch();
              }
            }}
            placeholder={t("searchPlaceholder")}
            autoComplete="off"
            autoFocus
            className="pl-9"
          />
          {matches.length > 0 ? (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addMedicine(m)}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
                >
                  <span className="min-w-0 truncate font-medium">{m.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {m.medicine_batches.reduce((s, b) => s + b.quantity_on_hand, 0)} {m.unit_label}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {isMobile ? (
          <Button type="button" variant="outline" size="icon" onClick={() => setScannerOpen(true)} title={t("scan")}>
            <ScanLine className="size-4" />
          </Button>
        ) : null}
      </div>

      <BarcodeScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScan={(code) => {
          const ok = handleScan(code);
          return { ok, label: ok ? (medicines.find((m) => scanMatchesBarcode(parseScan(code), m.barcode))?.name ?? code) : parseScan(code).canonical };
        }}
        continuous
        title={t("scan")}
        hint={t("scanHint")}
        permissionDeniedMessage={t("cameraDenied")}
        unavailableMessage={t("cameraUnavailable")}
        insecureContextMessage={t("cameraInsecure")}
      />

      {/* Lines being counted */}
      {order.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-4 py-12 text-center">
          <ClipboardCheck className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {order.map((id) => {
            const medicine = byId.get(id);
            if (!medicine) return null;
            return (
              <div key={id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate font-semibold">{medicine.name}</p>
                  <button
                    type="button"
                    onClick={() => setOrder((prev) => prev.filter((x) => x !== id))}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={t("remove")}
                    title={t("remove")}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  {medicine.medicine_batches.map((batch) => {
                    const raw = counts[batch.id] ?? "";
                    const counted = raw.trim() === "" ? null : Number(raw);
                    const valid = counted !== null && Number.isInteger(counted) && counted >= 0;
                    const delta = valid ? counted - batch.quantity_on_hand : null;
                    return (
                      <div key={batch.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg bg-muted/40 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {t("batch")} {batch.batch_no}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {t("expiry")} {formatDate(batch.expiry_date)} · {t("system")}: {batch.quantity_on_hand} {medicine.unit_label}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {delta !== null && delta !== 0 ? (
                            <Badge variant={delta < 0 ? "destructive" : "warning"}>{delta > 0 ? `+${delta}` : delta}</Badge>
                          ) : delta === 0 ? (
                            <Badge variant="success">✓</Badge>
                          ) : null}
                          <Input
                            id={`count-${batch.id}`}
                            inputMode="numeric"
                            value={raw}
                            placeholder={t("counted")}
                            aria-label={`${t("counted")} ${batch.batch_no}`}
                            onChange={(e) => setCounts((prev) => ({ ...prev, [batch.id]: e.target.value.replace(/[^\d]/g, "") }))}
                            className={cn("h-10 w-24 text-center text-base font-semibold", raw && !valid && "border-destructive")}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary + apply */}
      {order.length > 0 ? (
        <div className="sticky bottom-14 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-md sm:bottom-2">
          <div className="text-xs text-muted-foreground">
            <p>
              <span className="font-semibold text-foreground">{countedLines}</span> {t("summaryCounted")} ·{" "}
              <span className="font-semibold text-foreground">{diffs.length}</span> {t("summaryDiffs")}
            </p>
            {diffs.length > 0 ? (
              <p>
                {t("shortage")} <span className="font-semibold text-destructive">{shortage}</span> · {t("surplus")}{" "}
                <span className="font-semibold text-warning">{surplus}</span>
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
              {t("clearAll")}
            </Button>
            <Button type="button" disabled={diffs.length === 0} onClick={() => setReviewOpen(true)}>
              {t("review")}
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={reviewOpen} onOpenChange={(open) => !isApplying && setReviewOpen(open)}>
        <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b p-5">
            <DialogTitle>{t("reviewTitle")}</DialogTitle>
            <DialogDescription>{t("reviewIntro", { count: diffs.length })}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <ul className="flex flex-col gap-2 text-sm">
              {diffs.map((d) => (
                <li key={d.batch.id} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{d.medicine.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t("batch")} {d.batch.batch_no}: {d.batch.quantity_on_hand} → {d.counted}
                    </span>
                  </span>
                  <Badge variant={d.delta < 0 ? "destructive" : "warning"}>{d.delta > 0 ? `+${d.delta}` : d.delta}</Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">{t("reviewNote")}</p>
          </div>
          <DialogFooter className="shrink-0 border-t p-4">
            <Button type="button" variant="outline" disabled={isApplying} onClick={() => setReviewOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={isApplying} loading={isApplying} onClick={apply}>
              {isApplying && progress ? t("applying", { done: progress.done, total: progress.total }) : t("apply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
