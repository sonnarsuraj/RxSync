"use client";

// Self-contained "Add to shortbook" dialog + server action call. Mount it anywhere (billing, inventory...):
//   <ShortbookQuickAdd />                                        -> renders its own "Shortbook" button
//   <ShortbookQuickAdd defaultItemName="Dolo 650" defaultMedicineId={12} trigger={<Button>...</Button>} />
// Works on a phone in two taps: open, type the name (pick a suggestion or keep it as free text), Add.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BookmarkPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createShortbookEntry } from "@/lib/actions/orders";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Suggestion = { id: number; name: string; unit_label: string | null };

export type ShortbookQuickAddProps = {
  trigger?: ReactNode;
  defaultItemName?: string;
  defaultMedicineId?: number | null;
  defaultCustomer?: { id?: number | null; name?: string; phone?: string | null };
  onAdded?: () => void;
  className?: string;
  /** Controlled mode: the caller owns open state and renders no trigger (hideTrigger). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

export function ShortbookQuickAdd({ trigger, defaultItemName = "", defaultMedicineId = null, defaultCustomer, onAdded, className, open: openProp, onOpenChange, hideTrigger }: ShortbookQuickAddProps) {
  const t = useTranslations("Orders");
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [name, setName] = useState(defaultItemName);
  const [medicineId, setMedicineId] = useState<number | null>(defaultMedicineId);
  const [qty, setQty] = useState("1");
  const [showCustomer, setShowCustomer] = useState(!!(defaultCustomer?.name || defaultCustomer?.phone));
  const [customerName, setCustomerName] = useState(defaultCustomer?.name ?? "");
  const [phone, setPhone] = useState(defaultCustomer?.phone ?? "");
  const [notify, setNotify] = useState(false);
  const [note, setNote] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  function reset() {
    setName(defaultItemName);
    setMedicineId(defaultMedicineId);
    setQty("1");
    setShowCustomer(!!(defaultCustomer?.name || defaultCustomer?.phone));
    setCustomerName(defaultCustomer?.name ?? "");
    setPhone(defaultCustomer?.phone ?? "");
    setNotify(false);
    setNote("");
    setSuggestions([]);
    setError(null);
  }

  // Debounced medicine search over this store's catalogue (RLS limits it to the store).
  useEffect(() => {
    const term = name.trim().replace(/[%,()*]/g, " ").trim();
    if (!open || medicineId != null || term.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuggestions([]);
      return;
    }
    const seq = ++searchSeq.current;
    const handle = window.setTimeout(async () => {
      const { data } = await createClient()
        .from("medicines")
        .select("id, name, unit_label")
        .eq("is_active", true)
        .ilike("name", `%${term}%`)
        .order("name")
        .limit(6);
      if (seq === searchSeq.current) setSuggestions((data as Suggestion[] | null) ?? []);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [name, medicineId, open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const quantity = Number(qty);
    if (!name.trim()) return setError(t("errors.nameRequired"));
    if (!Number.isFinite(quantity) || quantity <= 0) return setError(t("errors.invalidInput"));
    if (notify && !phone.trim()) return setError(t("errors.phoneNeededForNotify"));
    setSaving(true);
    const res = await createShortbookEntry({
      medicineId,
      itemName: name.trim(),
      quantity,
      customerId: defaultCustomer?.id ?? null,
      customerName: customerName.trim() || undefined,
      customerPhone: phone.trim() || undefined,
      notifyWhenAvailable: notify,
      note: note.trim() || undefined,
    });
    setSaving(false);
    if (res.error) return setError(t(`errors.${res.error}` as never));
    toast.success(t("shortbook.added"));
    setOpen(false);
    reset();
    onAdded?.();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reset();
      }}
    >
      {hideTrigger ? null : (
        <DialogTrigger
          render={
            (trigger as React.ReactElement | undefined) ?? (
              <Button type="button" variant="outline" className={cn("whitespace-nowrap", className)}>
                <BookmarkPlus className="h-4 w-4" />
                {t("shortbook.addButton")}
              </Button>
            )
          }
        />
      )}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("shortbook.addTitle")}</DialogTitle>
          <DialogDescription>{t("shortbook.addHint")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sb-name">{t("shortbook.itemLabel")}</Label>
            <Input
              id="sb-name"
              value={name}
              autoFocus
              autoComplete="off"
              placeholder={t("shortbook.itemPlaceholder")}
              maxLength={200}
              className="h-11 text-base sm:text-sm"
              onChange={(e) => {
                setName(e.target.value);
                setMedicineId(null);
              }}
            />
            {medicineId != null ? (
              <p className="text-xs text-primary">{t("shortbook.linkedToCatalogue")}</p>
            ) : suggestions.length > 0 ? (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card" role="listbox">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setName(s.name);
                        setMedicineId(s.id);
                        setSuggestions([]);
                      }}
                    >
                      <span className="truncate">{s.name}</span>
                      {s.unit_label ? <span className="shrink-0 text-xs text-muted-foreground">{s.unit_label}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : name.trim().length >= 2 ? (
              <p className="text-xs text-muted-foreground">{t("shortbook.freeTextHint")}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sb-qty">{t("shortbook.qtyLabel")}</Label>
            <Input
              id="sb-qty"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={qty}
              className="h-11 w-32 text-base tabular-nums sm:text-sm"
              onChange={(e) => setQty(e.target.value)}
            />
          </div>

          {showCustomer ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sb-cname">{t("shortbook.customerName")}</Label>
                <Input id="sb-cname" value={customerName} maxLength={120} className="h-11 text-base sm:text-sm" onChange={(e) => setCustomerName(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sb-phone">{t("shortbook.customerPhone")}</Label>
                <Input id="sb-phone" type="tel" inputMode="tel" value={phone} maxLength={15} className="h-11 text-base sm:text-sm" onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="sb-notify" className="text-sm">
                  {t("shortbook.notifyLabel")}
                </Label>
                <Switch id="sb-notify" checked={notify} onCheckedChange={setNotify} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sb-note">{t("shortbook.noteLabel")}</Label>
                <Input id="sb-note" value={note} maxLength={500} className="h-11 text-base sm:text-sm" onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
          ) : (
            <Button type="button" variant="ghost" className="h-11 justify-start whitespace-nowrap px-1 text-primary" onClick={() => setShowCustomer(true)}>
              {t("shortbook.addCustomer")}
            </Button>
          )}

          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="submit" size="lg" disabled={saving} className="whitespace-nowrap">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("shortbook.addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
