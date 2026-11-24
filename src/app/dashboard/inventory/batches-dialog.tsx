"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { updateBatchDetails } from "@/lib/actions/corrections";
import { todayKeyIST } from "@/lib/date-utils";

type Batch = {
  id: number;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
  mrp: number;
};

type BatchDraft = { batchNo: string; expiryDate: string; mrp: string };

export function BatchesDialog({
  medicineId,
  medicineName,
  canEdit = false,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  medicineId: number;
  medicineName: string;
  canEdit?: boolean;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("Inventory");
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const tc = useTranslations("Corrections");
  const [internalOpen, setInternalOpen] = useState(false);
  // Inline edit of one batch at a time - fixes a mistyped batch no./expiry/MRP
  // from a purchase entry without faking a purchase or stock adjustment.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<BatchDraft>({ batchNo: "", expiryDate: "", mrp: "" });
  const [isSaving, startSaving] = useTransition();
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;

  // Fetch-on-open must live in an effect watching `open`, not in the Dialog's
  // onOpenChange callback — that callback only fires for interactions Base UI
  // itself initiates (Escape, backdrop click, an internal trigger). When this
  // dialog is opened externally (a row-actions dropdown flipping the `open`
  // prop), onOpenChange never fires, so a fetch placed there never runs.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand, mrp")
      .eq("medicine_id", medicineId)
      .order("expiry_date")
      .then(({ data }) => {
        if (!cancelled) setBatches(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, medicineId]);

  // Derived, not stored: loading is exactly "dialog open, fetch not back yet."
  const loading = open && batches === null;

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      // Force a refetch next open — quantities may have changed since.
      setBatches(null);
      setEditingId(null);
    }
  }

  function startEdit(batch: Batch) {
    setEditingId(batch.id);
    setDraft({ batchNo: batch.batch_no, expiryDate: batch.expiry_date, mrp: String(batch.mrp ?? 0) });
  }

  function saveEdit(batchId: number) {
    const mrp = Number(draft.mrp);
    if (!draft.batchNo.trim() || !draft.expiryDate || !Number.isFinite(mrp) || mrp < 0) {
      toast.error(tc("errors.invalidInput"));
      return;
    }
    startSaving(async () => {
      const res = await updateBatchDetails({
        batchId,
        batchNo: draft.batchNo.trim(),
        expiryDate: draft.expiryDate,
        mrp,
      });
      if (res.error) {
        toast.error(tc.has(`errors.${res.error}`) ? tc(`errors.${res.error}`) : tc("errors.saveFailed"));
        return;
      }
      setBatches((prev) =>
        (prev ?? [])
          .map((b) =>
            b.id === batchId ? { ...b, batch_no: draft.batchNo.trim(), expiry_date: draft.expiryDate, mrp } : b,
          )
          .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)),
      );
      setEditingId(null);
      toast.success(tc("batchUpdated"));
    });
  }

  // Date-string comparison, not `new Date() < new Date()` — the latter compares
  // full timestamps, so a batch expiring today (parsed as that date's midnight)
  // reads as already "expired" the moment it's past midnight, contradicting
  // both create_sale's own `< private.store_today()` check and addMedicineToCart's
  // `.gte("expiry_date", todayStr)` filter, which both correctly still allow
  // selling a batch on its exact expiry date. Found verifying an external
  // review's expiry-boundary concern (2026-09-22) — this dialog was the one
  // place in the app with the time-of-day mismatch.
  // India calendar day, the same day create_sale checks against (private.store_today()).
  const now = new Date();
  const todayStr = todayKeyIST(now);
  const in30DaysStr = todayKeyIST(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[88dvh] w-[95vw] sm:max-w-2xl p-0 gap-0 overflow-hidden">
        <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
          <DialogHeader>
            <DialogTitle>{t("batchesTitle")}</DialogTitle>
            <DialogDescription>{medicineName}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : batches && batches.length > 0 ? (
            <>
              {/* Mobile Card List (below sm) */}
              <div className="flex flex-col gap-2.5 sm:hidden">
                {batches.map((batch) => {
                  const isExpired = batch.expiry_date < todayStr;
                  const isExpiringSoon = !isExpired && batch.expiry_date <= in30DaysStr;
                  if (editingId === batch.id) {
                    return (
                      <div key={batch.id} className="rounded-xl border border-primary/30 bg-card p-3.5 space-y-3 shadow-xs">
                        <div className="flex items-center justify-between pb-1 border-b border-border/60">
                          <span className="text-xs font-bold text-primary">{tc("editBatch")}</span>
                          <span className="text-xs text-muted-foreground">{t("batchesInStock", { count: batch.quantity_on_hand })}</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[0.6875rem] font-semibold text-muted-foreground">{t("batchNo")}</label>
                          <Input
                            value={draft.batchNo}
                            maxLength={50}
                            aria-label={t("batchNo")}
                            onChange={(e) => setDraft((d) => ({ ...d, batchNo: e.target.value }))}
                            className="h-9 text-sm"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[0.6875rem] font-semibold text-muted-foreground">{t("expiryDate")}</label>
                            <Input
                              type="date"
                              value={draft.expiryDate}
                              aria-label={t("expiryDate")}
                              onChange={(e) => setDraft((d) => ({ ...d, expiryDate: e.target.value }))}
                              className="h-9 text-xs"
                            />
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[0.6875rem] font-semibold text-muted-foreground">MRP (₹)</label>
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              inputMode="decimal"
                              value={draft.mrp}
                              aria-label="MRP"
                              onChange={(e) => setDraft((d) => ({ ...d, mrp: e.target.value }))}
                              className="h-9 text-sm font-semibold"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <Button size="sm" className="flex-1 h-9 font-semibold" onClick={() => saveEdit(batch.id)} disabled={isSaving}>
                            {tc("save")}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-9 px-3" onClick={() => setEditingId(null)} disabled={isSaving}>
                            {tc("back")}
                          </Button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={batch.id} className="rounded-xl border border-border bg-card p-3 shadow-xs flex items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-foreground truncate">{batch.batch_no}</span>
                          {isExpired ? (
                            <Badge variant="destructive" className="text-[0.625rem] px-1.5 py-0">{t("expired")}</Badge>
                          ) : isExpiringSoon ? (
                            <Badge variant="secondary" className="text-[0.625rem] px-1.5 py-0">{t("expiringSoon")}</Badge>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground flex items-center gap-3 mt-0.5 flex-wrap">
                          <span>{t("expiryDate")}: {new Date(batch.expiry_date).toLocaleDateString()}</span>
                          <span>{t("quantity")}: <strong className="text-foreground font-semibold">{batch.quantity_on_hand}</strong></span>
                          <span>MRP: <strong className="text-foreground font-semibold">{batch.mrp ? `₹${Number(batch.mrp).toFixed(2)}` : "—"}</strong></span>
                        </div>
                      </div>
                      {canEdit ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 px-2.5 shrink-0 gap-1 text-xs"
                          onClick={() => startEdit(batch)}
                          disabled={editingId !== null}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>{tc("editBatch")}</span>
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View (sm and above) */}
              <div className="hidden sm:block overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("batchNo")}</TableHead>
                      <TableHead>{t("expiryDate")}</TableHead>
                      <TableHead>{t("quantity")}</TableHead>
                      <TableHead>MRP</TableHead>
                      {canEdit ? <TableHead className="w-[1%]"></TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batches.map((batch) => {
                      const isExpired = batch.expiry_date < todayStr;
                      const isExpiringSoon = !isExpired && batch.expiry_date <= in30DaysStr;
                      if (editingId === batch.id) {
                        return (
                          <TableRow key={batch.id}>
                            <TableCell>
                              <Input
                                value={draft.batchNo}
                                maxLength={50}
                                aria-label={t("batchNo")}
                                onChange={(e) => setDraft((d) => ({ ...d, batchNo: e.target.value }))}
                                className="h-8 min-w-[5.625rem]"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="date"
                                value={draft.expiryDate}
                                aria-label={t("expiryDate")}
                                onChange={(e) => setDraft((d) => ({ ...d, expiryDate: e.target.value }))}
                                className="h-8 min-w-[8.125rem]"
                              />
                            </TableCell>
                            <TableCell>{batch.quantity_on_hand}</TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                inputMode="decimal"
                                value={draft.mrp}
                                aria-label="MRP"
                                onChange={(e) => setDraft((d) => ({ ...d, mrp: e.target.value }))}
                                className="h-8 w-[5.625rem]"
                              />
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button size="sm" onClick={() => saveEdit(batch.id)} disabled={isSaving}>
                                  {tc("save")}
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => setEditingId(null)} disabled={isSaving}>
                                  {tc("back")}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      }
                      return (
                        <TableRow key={batch.id}>
                          <TableCell>{batch.batch_no}</TableCell>
                          <TableCell>
                            {new Date(batch.expiry_date).toLocaleDateString()}{" "}
                            {isExpired ? (
                              <Badge variant="destructive">{t("expired")}</Badge>
                            ) : isExpiringSoon ? (
                              <Badge variant="secondary">{t("expiringSoon")}</Badge>
                            ) : null}
                          </TableCell>
                          <TableCell>{batch.quantity_on_hand}</TableCell>
                          <TableCell>{batch.mrp ? Number(batch.mrp).toFixed(2) : "—"}</TableCell>
                          {canEdit ? (
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                title={tc("editBatch")}
                                onClick={() => startEdit(batch)}
                                disabled={editingId !== null}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noBatchesYet")}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
