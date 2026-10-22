"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BellRing, BookOpen, CheckCircle2, MessageCircle, Pencil, RotateCcw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ShortbookQuickAdd } from "@/components/shortbook-quick-add";
import { setShortbookStatus, updateShortbookEntry } from "@/lib/actions/orders";
import { formatQty } from "@/lib/reorder";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

export type ShortbookRow = {
  id: number;
  medicineId: number | null;
  itemName: string;
  quantity: number;
  customerId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  notifyWhenAvailable: boolean;
  note: string | null;
  status: "open" | "ordered" | "fulfilled" | "dismissed";
  createdAt: string;
  /** Stock on hand now (null for free-text items we cannot match to the catalogue). */
  onHand: number | null;
  sellingPrice: number | null;
  unitLabel: string | null;
};

type Filter = "open" | "ordered" | "fulfilled" | "dismissed";

function ageDays(iso: string) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
}

export function ShortbookTab({ entries, canWrite, storeName, loadFailed }: { entries: ShortbookRow[]; canWrite: boolean; storeName: string; loadFailed: boolean }) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("open");
  const [editing, setEditing] = useState<ShortbookRow | null>(null);
  const [pending, startTransition] = useTransition();

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { open: 0, ordered: 0, fulfilled: 0, dismissed: 0 };
    for (const e of entries) c[e.status]++;
    return c;
  }, [entries]);

  const nowInStock = useMemo(
    () => entries.filter((e) => (e.status === "open" || e.status === "ordered") && e.medicineId != null && (e.onHand ?? 0) > 0),
    [entries],
  );

  const lostRevenue = useMemo(
    () => entries.filter((e) => e.status === "open").reduce((sum, e) => sum + (e.sellingPrice != null ? e.quantity * e.sellingPrice : 0), 0),
    [entries],
  );

  const visible = entries.filter((e) => e.status === filter);

  function changeStatus(id: number, status: Filter, doneKey: string) {
    startTransition(async () => {
      const res = await setShortbookStatus({ id, status });
      if (res.error) toast.error(t(`errors.${res.error}` as never));
      else {
        toast.success(t(doneKey as never));
        router.refresh();
      }
    });
  }

  function notifyCustomer(e: ShortbookRow) {
    if (!e.customerPhone || !isPlausiblePhone(e.customerPhone)) return;
    const message = t("shortbook.waMessage", { name: e.customerName || "", item: e.itemName, store: storeName });
    window.open(buildWhatsAppShareUrl(e.customerPhone, message), "_blank", "noopener,noreferrer");
  }

  const chips: Array<[Filter, string]> = [
    ["open", t("shortbook.filterOpen", { count: counts.open })],
    ["ordered", t("shortbook.filterOrdered", { count: counts.ordered })],
    ["fulfilled", t("shortbook.filterFulfilled", { count: counts.fulfilled })],
    ["dismissed", t("shortbook.filterDismissed", { count: counts.dismissed })],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">{t("shortbook.intro")}</p>
        <ShortbookQuickAdd onAdded={() => router.refresh()} className="h-11 sm:h-9" />
      </div>

      {loadFailed ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center text-sm font-medium text-destructive">{t("loadFailed")}</p>
      ) : null}

      {nowInStock.length > 0 ? (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10" aria-label={t("shortbook.nowInStock")}>
          <div className="mb-3 flex items-center gap-2">
            <BellRing className="size-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold">{t("shortbook.nowInStockTitle", { count: nowInStock.length })}</h2>
          </div>
          <ul className="flex flex-col gap-2">
            {nowInStock.map((e) => {
              const canMessage = !!e.customerPhone && isPlausiblePhone(e.customerPhone);
              return (
                <li key={e.id} className="flex flex-col gap-2 rounded-lg border border-emerald-200/70 bg-card p-3 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-500/20">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{e.itemName}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("shortbook.inStockLine", { qty: formatQty(e.onHand ?? 0), wanted: formatQty(e.quantity) })}
                      {e.customerName ? ` · ${e.customerName}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canMessage ? (
                      <Button type="button" variant="outline" className="h-11 whitespace-nowrap sm:h-9" onClick={() => notifyCustomer(e)}>
                        <MessageCircle className="h-4 w-4" />
                        {t("shortbook.messageCustomer")}
                      </Button>
                    ) : null}
                    {canWrite ? (
                      <Button type="button" className="h-11 whitespace-nowrap sm:h-9" disabled={pending} onClick={() => changeStatus(e.id, "fulfilled", "shortbook.markedFulfilled")}>
                        <CheckCircle2 className="h-4 w-4" />
                        {t("shortbook.markFulfilled")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {counts.open > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="min-w-0">
            <p className="text-xs font-medium text-amber-900 dark:text-amber-200">{t("shortbook.lostRevenue")}</p>
            <p className="text-[0.6875rem] text-amber-800/80 dark:text-amber-300/80">{t("shortbook.lostRevenueHint")}</p>
          </div>
          <p className="shrink-0 text-lg font-semibold tabular-nums text-amber-900 dark:text-amber-200">{formatCurrency(lostRevenue)}</p>
        </div>
      ) : null}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {chips.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={cn(
              "h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors",
              filter === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-4 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-muted">
            <BookOpen className="size-7 text-muted-foreground" />
          </span>
          <p className="text-base font-semibold">{t("shortbook.emptyTitle")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("shortbook.emptyBody")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((e) => (
            <li key={e.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{e.itemName}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t("shortbook.qtyLine", { qty: formatQty(e.quantity) })}
                    {e.unitLabel ? ` ${e.unitLabel}` : ""} · {t("shortbook.daysAgo", { days: ageDays(e.createdAt) })}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {e.notifyWhenAvailable ? <Badge variant="secondary">{t("shortbook.notifyBadge")}</Badge> : null}
                  {e.medicineId != null && (e.onHand ?? 0) > 0 && (e.status === "open" || e.status === "ordered") ? (
                    <Badge variant="success">{t("shortbook.inStockBadge")}</Badge>
                  ) : null}
                </div>
              </div>
              {e.customerName || e.customerPhone ? (
                <p className="truncate text-sm">
                  {e.customerName}
                  {e.customerName && e.customerPhone ? " · " : ""}
                  <span className="tabular-nums text-muted-foreground">{e.customerPhone}</span>
                </p>
              ) : null}
              {e.note ? <p className="text-sm text-muted-foreground">{e.note}</p> : null}
              {canWrite ? (
                <div className="flex flex-wrap gap-2">
                  {e.status === "open" || e.status === "ordered" ? (
                    <>
                      {e.status === "open" ? (
                        <Button type="button" variant="outline" size="sm" className="h-10 whitespace-nowrap sm:h-8" disabled={pending} onClick={() => changeStatus(e.id, "ordered", "shortbook.markedOrdered")}>
                          {t("shortbook.markOrdered")}
                        </Button>
                      ) : null}
                      <Button type="button" variant="outline" size="sm" className="h-10 whitespace-nowrap sm:h-8" disabled={pending} onClick={() => changeStatus(e.id, "fulfilled", "shortbook.markedFulfilled")}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("shortbook.fulfilled")}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" className="h-10 whitespace-nowrap sm:h-8" onClick={() => setEditing(e)}>
                        <Pencil className="h-3.5 w-3.5" />
                        {t("shortbook.edit")}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" className="h-10 whitespace-nowrap text-muted-foreground sm:h-8" disabled={pending} onClick={() => changeStatus(e.id, "dismissed", "shortbook.markedDismissed")}>
                        <XCircle className="h-3.5 w-3.5" />
                        {t("shortbook.dismiss")}
                      </Button>
                    </>
                  ) : (
                    <Button type="button" variant="outline" size="sm" className="h-10 whitespace-nowrap sm:h-8" disabled={pending} onClick={() => changeStatus(e.id, "open", "shortbook.reopened")}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      {t("shortbook.reopen")}
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editing ? <EditDialog entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </div>
  );
}

function EditDialog({ entry, onClose, onSaved }: { entry: ShortbookRow; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("Orders");
  const [name, setName] = useState(entry.itemName);
  const [qty, setQty] = useState(String(entry.quantity));
  const [customerName, setCustomerName] = useState(entry.customerName ?? "");
  const [phone, setPhone] = useState(entry.customerPhone ?? "");
  const [notify, setNotify] = useState(entry.notifyWhenAvailable);
  const [note, setNote] = useState(entry.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);
    const quantity = Number(qty);
    if (!name.trim() || !Number.isFinite(quantity) || quantity <= 0) return setError(t("errors.invalidInput"));
    setSaving(true);
    const res = await updateShortbookEntry({
      id: entry.id,
      medicineId: name.trim() === entry.itemName ? entry.medicineId : null,
      itemName: name.trim(),
      quantity,
      customerId: entry.customerId,
      customerName: customerName.trim() || undefined,
      customerPhone: phone.trim() || undefined,
      notifyWhenAvailable: notify,
      note: note.trim() || undefined,
    });
    setSaving(false);
    if (res.error) return setError(t(`errors.${res.error}` as never));
    toast.success(t("shortbook.saved"));
    onSaved();
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("shortbook.editTitle")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sbe-name">{t("shortbook.itemLabel")}</Label>
            <Input id="sbe-name" value={name} maxLength={200} className="h-11 text-base sm:text-sm" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sbe-qty">{t("shortbook.qtyLabel")}</Label>
            <Input id="sbe-qty" type="number" inputMode="decimal" min="0" step="any" value={qty} className="h-11 w-32 text-base tabular-nums sm:text-sm" onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sbe-cn">{t("shortbook.customerName")}</Label>
            <Input id="sbe-cn" value={customerName} maxLength={120} className="h-11 text-base sm:text-sm" onChange={(e) => setCustomerName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sbe-ph">{t("shortbook.customerPhone")}</Label>
            <Input id="sbe-ph" type="tel" inputMode="tel" value={phone} maxLength={15} className="h-11 text-base sm:text-sm" onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="sbe-notify">{t("shortbook.notifyLabel")}</Label>
            <Switch id="sbe-notify" checked={notify} onCheckedChange={setNotify} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sbe-note">{t("shortbook.noteLabel")}</Label>
            <Input id="sbe-note" value={note} maxLength={500} className="h-11 text-base sm:text-sm" onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" className="whitespace-nowrap" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" disabled={saving} className="whitespace-nowrap">{t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
