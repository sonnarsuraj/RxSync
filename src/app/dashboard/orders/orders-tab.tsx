"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, MessageCircle, PackagePlus, Printer, Send, Trash2, Truck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { receivePurchaseOrder, setPurchaseOrderStatus, updateDraftPurchaseOrder } from "@/lib/actions/orders";
import { buildPoText, formatQty, lineVariance, poTotals, type PoStatus } from "@/lib/reorder";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export type PoItemRow = {
  id: number;
  medicineId: number | null;
  itemName: string;
  orderedQty: number;
  receivedQty: number;
  rate: number | null;
};

export type PoRow = {
  id: number;
  poNumber: string;
  status: PoStatus;
  supplierId: number | null;
  supplierName: string | null;
  supplierPhone: string | null;
  expectedOn: string | null;
  notes: string | null;
  createdAt: string;
  items: PoItemRow[];
};

const STATUS_VARIANT: Record<PoStatus, "secondary" | "default" | "warning" | "success" | "destructive"> = {
  draft: "secondary",
  sent: "default",
  partial: "warning",
  received: "success",
  cancelled: "destructive",
};

export function StatusChip({ status }: { status: PoStatus }) {
  const t = useTranslations("Orders");
  return <Badge variant={STATUS_VARIANT[status]}>{t(`po.status.${status}` as never)}</Badge>;
}

export function OrdersTab({ orders, selectedId, storeName, loadFailed }: { orders: PoRow[]; selectedId: number | null; storeName: string; loadFailed: boolean }) {
  const t = useTranslations("Orders");
  const [filter, setFilter] = useState<PoStatus | "all">("all");
  const selected = selectedId != null ? orders.find((o) => o.id === selectedId) ?? null : null;

  if (selected) return <PoDetail key={selected.id} po={selected} storeName={storeName} />;

  const counts: Record<string, number> = { all: orders.length };
  for (const o of orders) counts[o.status] = (counts[o.status] ?? 0) + 1;
  const chips: Array<PoStatus | "all"> = ["all", "draft", "sent", "partial", "received", "cancelled"];
  const visible = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("po.intro")}</p>
      {loadFailed ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center text-sm font-medium text-destructive">{t("loadFailed")}</p>
      ) : null}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {chips.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={filter === c}
            onClick={() => setFilter(c)}
            className={cn(
              "h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors",
              filter === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {c === "all" ? t("po.filterAll", { count: counts.all }) : `${t(`po.status.${c}` as never)} (${counts[c] ?? 0})`}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-4 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-muted">
            <Truck className="size-7 text-muted-foreground" />
          </span>
          <p className="text-base font-semibold">{t("po.emptyTitle")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("po.emptyBody")}</p>
          <Button variant="outline" className="whitespace-nowrap" render={<Link href="/dashboard/orders?tab=reorder" />} nativeButton={false}>
            {t("po.goReorder")}
          </Button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((o) => {
            const totals = poTotals(o.items.map((i) => ({ itemName: i.itemName, orderedQty: i.orderedQty, receivedQty: i.receivedQty, rate: i.rate })));
            return (
              <li key={o.id}>
                <Link
                  href={`/dashboard/orders?tab=orders&po=${o.id}`}
                  className="flex min-h-11 flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-semibold tabular-nums">{o.poNumber}</p>
                      <p className="truncate text-sm text-muted-foreground">{o.supplierName ?? t("reorder.unassigned")}</p>
                    </div>
                    <StatusChip status={o.status} />
                  </div>
                  <div className="flex items-end justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {t("po.itemsCount", { count: o.items.length })} · {formatDate(o.createdAt)}
                    </span>
                    {totals.unknownRates < o.items.length ? <span className="text-sm font-semibold tabular-nums text-foreground">{formatCurrency(totals.amount)}</span> : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PoDetail({ po, storeName }: { po: PoRow; storeName: string }) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const editable = po.status === "draft";
  const [qty, setQty] = useState<Record<number, string>>({});
  const [rate, setRate] = useState<Record<number, string>>({});
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [expectedOn, setExpectedOn] = useState(po.expectedOn ?? "");
  const [notes, setNotes] = useState(po.notes ?? "");
  const [receiving, setReceiving] = useState(false);
  const dirty = Object.keys(qty).length > 0 || Object.keys(rate).length > 0 || removed.size > 0 || expectedOn !== (po.expectedOn ?? "") || notes !== (po.notes ?? "");

  const lines = useMemo(
    () =>
      po.items
        .filter((i) => !removed.has(i.id))
        .map((i) => ({
          ...i,
          orderedQty: editable && qty[i.id] !== undefined ? Number(qty[i.id]) || 0 : i.orderedQty,
          rate: editable && rate[i.id] !== undefined ? (rate[i.id].trim() === "" ? null : Number(rate[i.id]) || 0) : i.rate,
        })),
    [po.items, removed, qty, rate, editable],
  );
  const totals = poTotals(lines);
  const showVariance = po.status === "partial" || po.status === "received";
  const hasRates = totals.unknownRates < lines.length;

  const labels = {
    title: t("po.textTitle"),
    to: t("po.textTo"),
    date: t("po.textDate"),
    expected: t("po.textExpected"),
    notes: t("po.textNotes"),
    thanks: t("po.textThanks"),
  };
  const text = buildPoText({
    storeName,
    poNumber: po.poNumber,
    supplierName: po.supplierName,
    dateLabel: formatDate(po.createdAt),
    expectedLabel: po.expectedOn ? formatDate(`${po.expectedOn}T00:00:00`) : null,
    lines: po.items,
    notes: po.notes,
    labels,
  });

  function share() {
    const url =
      po.supplierPhone && isPlausiblePhone(po.supplierPhone)
        ? buildWhatsAppShareUrl(po.supplierPhone, text)
        : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("po.copied"));
    } catch {
      toast.error(t("po.copyFailed"));
    }
  }

  function run(action: () => Promise<{ error?: string }>, okKey: string) {
    startTransition(async () => {
      const res = await action();
      if (res.error) toast.error(t(`errors.${res.error}` as never));
      else {
        toast.success(t(okKey as never));
        router.refresh();
      }
    });
  }

  function saveDraft() {
    if (lines.some((l) => !(l.orderedQty > 0))) return toast.error(t("errors.invalidInput"));
    run(
      () =>
        updateDraftPurchaseOrder({
          poId: po.id,
          expectedOn: expectedOn || null,
          notes: notes.trim() || null,
          items: lines.map((l) => ({ id: l.id, quantity: l.orderedQty, rate: l.rate })),
          removeIds: [...removed],
        }),
      "po.saved",
    );
  }

  function setStatus(status: PoStatus, okKey: string) {
    run(() => setPurchaseOrderStatus({ poId: po.id, status }), okKey);
  }

  const purchaseHref = `/dashboard/purchases/new${po.supplierId ? `?supplierId=${po.supplierId}` : ""}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Print stylesheet: only the #po-print block is shown when printing / saving as PDF. */}
      <style>{`@media print { body * { visibility: hidden !important; } #po-print, #po-print * { visibility: visible !important; } #po-print { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; } .po-no-print { display: none !important; } }`}</style>

      <div className="po-no-print">
        <Button variant="ghost" className="h-11 -ml-2 whitespace-nowrap sm:h-9" render={<Link href="/dashboard/orders?tab=orders" />} nativeButton={false}>
          <ArrowLeft className="h-4 w-4" />
          {t("po.back")}
        </Button>
      </div>

      <div id="po-print" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xl font-semibold tabular-nums">{po.poNumber}</p>
            <p className="text-sm text-muted-foreground">{storeName}</p>
            <p className="mt-1 text-sm">
              <span className="text-muted-foreground">{t("po.supplier")}: </span>
              <span className="font-medium">{po.supplierName ?? t("reorder.unassigned")}</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {t("po.created", { date: formatDate(po.createdAt) })}
              {po.expectedOn ? ` · ${t("po.expected", { date: formatDate(`${po.expectedOn}T00:00:00`) })}` : ""}
            </p>
          </div>
          <StatusChip status={po.status} />
        </div>

        {/* Phones: cards. md and up: table. */}
        <ul className="flex flex-col divide-y divide-border md:hidden">
          {lines.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 py-3 first:pt-0">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-sm font-semibold">{l.itemName}</p>
                {editable ? (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("po.removeLine")} className="po-no-print shrink-0" onClick={() => setRemoved((p) => new Set(p).add(l.id))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <LineCell label={t("po.ordered")}>
                  {editable ? (
                    <Input type="number" inputMode="decimal" min="0" step="any" aria-label={t("po.ordered")} className="h-11 text-base tabular-nums" value={qty[l.id] ?? String(l.orderedQty)} onChange={(e) => setQty((p) => ({ ...p, [l.id]: e.target.value }))} />
                  ) : (
                    <span className="text-sm font-medium tabular-nums">{formatQty(l.orderedQty)}</span>
                  )}
                </LineCell>
                <LineCell label={showVariance ? t("po.received") : t("po.rate")}>
                  {showVariance ? (
                    <span className="text-sm font-medium tabular-nums">{formatQty(l.receivedQty)}</span>
                  ) : editable ? (
                    <Input type="number" inputMode="decimal" min="0" step="any" aria-label={t("po.rate")} className="h-11 text-base tabular-nums" value={rate[l.id] ?? (l.rate != null ? String(l.rate) : "")} onChange={(e) => setRate((p) => ({ ...p, [l.id]: e.target.value }))} />
                  ) : (
                    <span className="text-sm tabular-nums">{l.rate != null ? formatCurrency(l.rate) : "—"}</span>
                  )}
                </LineCell>
                <LineCell label={showVariance ? t("po.variance") : t("po.amount")}>
                  {showVariance ? <Variance value={lineVariance(l)} /> : <span className="text-sm tabular-nums">{l.rate != null ? formatCurrency(l.rate * l.orderedQty) : "—"}</span>}
                </LineCell>
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">{t("po.item")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("po.ordered")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("po.received")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("po.variance")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("po.rate")}</th>
                <th className="py-2 pl-3 text-right font-medium">{t("po.amount")}</th>
                {editable ? <th className="po-no-print w-10" /> : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-b border-border/60 last:border-0">
                  <td className="py-2 pr-3 font-medium">{l.itemName}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {editable ? (
                      <Input type="number" inputMode="decimal" min="0" step="any" aria-label={t("po.ordered")} className="ml-auto h-9 w-24 text-right tabular-nums" value={qty[l.id] ?? String(l.orderedQty)} onChange={(e) => setQty((p) => ({ ...p, [l.id]: e.target.value }))} />
                    ) : (
                      formatQty(l.orderedQty)
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{showVariance || l.receivedQty > 0 ? formatQty(l.receivedQty) : "—"}</td>
                  <td className="px-3 py-2 text-right">{showVariance ? <Variance value={lineVariance(l)} /> : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {editable ? (
                      <Input type="number" inputMode="decimal" min="0" step="any" aria-label={t("po.rate")} className="ml-auto h-9 w-24 text-right tabular-nums" value={rate[l.id] ?? (l.rate != null ? String(l.rate) : "")} onChange={(e) => setRate((p) => ({ ...p, [l.id]: e.target.value }))} />
                    ) : l.rate != null ? (
                      formatCurrency(l.rate)
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 pl-3 text-right tabular-nums">{l.rate != null ? formatCurrency(l.rate * l.orderedQty) : "—"}</td>
                  {editable ? (
                    <td className="po-no-print py-2 pl-2 text-right">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("po.removeLine")} onClick={() => setRemoved((p) => new Set(p).add(l.id))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground tabular-nums">
            {t("po.totalsLine", { lines: lines.length, ordered: formatQty(totals.ordered), received: formatQty(totals.received) })}
          </span>
          <span className="font-semibold tabular-nums">
            {hasRates ? formatCurrency(totals.amount) : "—"}
            {hasRates && totals.unknownRates > 0 ? <span className="ml-2 text-xs font-normal text-muted-foreground">{t("po.someRatesUnknown", { count: totals.unknownRates })}</span> : null}
          </span>
        </div>

        {editable ? (
          <div className="po-no-print grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-expected">{t("po.expectedLabel")}</Label>
              <Input id="po-expected" type="date" value={expectedOn} className="h-11 sm:h-9" onChange={(e) => setExpectedOn(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-notes">{t("po.notesLabel")}</Label>
              <Input id="po-notes" value={notes} maxLength={1000} className="h-11 sm:h-9" onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
        ) : po.notes ? (
          <p className="text-sm text-muted-foreground">
            {t("po.notesLabel")}: {po.notes}
          </p>
        ) : null}
      </div>

      <div className="po-no-print flex flex-wrap gap-2">
        {editable && dirty ? (
          <Button type="button" className="h-11 whitespace-nowrap sm:h-9" disabled={pending} onClick={saveDraft}>
            <Check className="h-4 w-4" />
            {t("po.saveChanges")}
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="h-11 whitespace-nowrap sm:h-9" onClick={share}>
          <MessageCircle className="h-4 w-4" />
          {t("po.share")}
        </Button>
        <Button type="button" variant="outline" className="h-11 whitespace-nowrap sm:h-9" onClick={copy}>
          <Copy className="h-4 w-4" />
          {t("po.copyText")}
        </Button>
        <Button type="button" variant="outline" className="h-11 whitespace-nowrap sm:h-9" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {t("po.print")}
        </Button>
        {po.status === "draft" ? (
          <Button type="button" className="h-11 whitespace-nowrap sm:h-9" disabled={pending || dirty} onClick={() => setStatus("sent", "po.markedSent")}>
            <Send className="h-4 w-4" />
            {t("po.markSent")}
          </Button>
        ) : null}
        {po.status === "sent" || po.status === "partial" ? (
          <Button type="button" className="h-11 whitespace-nowrap sm:h-9" disabled={pending} onClick={() => setReceiving(true)}>
            <PackagePlus className="h-4 w-4" />
            {t("po.receive")}
          </Button>
        ) : null}
        {po.status === "draft" || po.status === "sent" || po.status === "partial" ? (
          <Button
            type="button"
            variant="destructive"
            className="h-11 whitespace-nowrap sm:h-9"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t("po.cancelConfirm", { number: po.poNumber }))) setStatus("cancelled", "po.markedCancelled");
            }}
          >
            <XCircle className="h-4 w-4" />
            {t("po.cancel")}
          </Button>
        ) : null}
      </div>

      {receiving ? <ReceiveDialog po={po} purchaseHref={purchaseHref} onClose={() => setReceiving(false)} onDone={() => { setReceiving(false); router.refresh(); }} /> : null}
    </div>
  );
}

function LineCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[0.6875rem] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Variance({ value }: { value: number }) {
  if (value === 0) return <span className="text-sm tabular-nums text-muted-foreground">0</span>;
  return (
    <span className={cn("text-sm font-medium tabular-nums", value < 0 ? "text-amber-700 dark:text-amber-400" : "text-primary")}>
      {value > 0 ? "+" : ""}
      {formatQty(value)}
    </span>
  );
}

function ReceiveDialog({ po, purchaseHref, onClose, onDone }: { po: PoRow; purchaseHref: string; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("Orders");
  const [vals, setVals] = useState<Record<number, string>>(() => Object.fromEntries(po.items.map((i) => [i.id, String(i.receivedQty)])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const lines: Array<{ id: number; receivedQty: number }> = [];
    for (const i of po.items) {
      const n = Number(vals[i.id]);
      if (!Number.isFinite(n) || n < 0) return setError(t("errors.invalidInput"));
      lines.push({ id: i.id, receivedQty: n });
    }
    setSaving(true);
    const res = await receivePurchaseOrder({ poId: po.id, lines });
    setSaving(false);
    if (res.error) return setError(t(`errors.${res.error}` as never));
    toast.success(t("po.receivedSaved"));
    onDone();
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("po.receiveTitle", { number: po.poNumber })}</DialogTitle>
          <DialogDescription>{t("po.receiveHint")}</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {t("po.noStockNote")}{" "}
          <Link href={purchaseHref} className="font-semibold underline underline-offset-2">
            {t("po.recordPurchase")}
          </Link>
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {po.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{i.itemName}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{t("po.orderedOf", { qty: formatQty(i.orderedQty) })}</p>
              </div>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label={t("po.receivedFor", { name: i.itemName })}
                className="h-11 w-24 shrink-0 text-right text-base tabular-nums sm:h-9 sm:text-sm"
                value={vals[i.id] ?? ""}
                onChange={(e) => setVals((p) => ({ ...p, [i.id]: e.target.value }))}
              />
              <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0 whitespace-nowrap sm:h-8" onClick={() => setVals((p) => ({ ...p, [i.id]: String(i.orderedQty) }))}>
                {t("po.fullQty")}
              </Button>
            </li>
          ))}
        </ul>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" className="whitespace-nowrap" onClick={onClose}>{t("cancel")}</Button>
          <Button type="button" disabled={saving} className="whitespace-nowrap" onClick={save}>{t("po.saveReceived")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
