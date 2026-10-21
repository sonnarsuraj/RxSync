"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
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
import { createClient } from "@/lib/supabase/client";
import { mergeCustomers, mergeMedicines } from "@/lib/actions/corrections";
import { cn } from "@/lib/utils";

type Candidate = { id: number; name: string; detail: string };

/**
 * Pick the record a duplicate should be folded into. The *source* (this
 * record) disappears; everything it had moves to the picked target — see
 * merge_customers / merge_medicines for exactly what moves.
 */
export function MergeIntoDialog({
  entity,
  sourceId,
  sourceName,
  open,
  onOpenChange,
}: {
  entity: "customer" | "medicine";
  sourceId: number;
  sourceName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Corrections");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (term.length < 2) {
      queueMicrotask(() => setResults([]));
      return;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      const supabase = createClient();
      const escaped = term.replace(/[%_,()]/g, " ");
      if (entity === "customer") {
        const { data } = await supabase
          .from("customers")
          .select("id, name, phone, credit_balance")
          .neq("id", sourceId)
          .or(`name.ilike.%${escaped}%,phone.ilike.%${escaped}%`)
          .order("name")
          .limit(8);
        if (!cancelled) {
          setResults(
            (data ?? []).map((c) => ({
              id: c.id,
              name: c.name,
              detail: [c.phone, `₹${Number(c.credit_balance).toFixed(2)}`].filter(Boolean).join(" · "),
            })),
          );
        }
      } else {
        const { data } = await supabase
          .from("medicines")
          .select("id, name, company, pack_size, unit_label")
          .neq("id", sourceId)
          .eq("is_active", true)
          .ilike("name", `%${escaped}%`)
          .order("name")
          .limit(8);
        if (!cancelled) {
          setResults(
            (data ?? []).map((m) => ({
              id: m.id,
              name: m.name,
              detail: [m.company, `${m.pack_size} ${m.unit_label}`].filter(Boolean).join(" · "),
            })),
          );
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query, open, entity, sourceId]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setQuery("");
      setResults([]);
      setSelected(null);
      setError(null);
    }
  }

  function handleMerge() {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      const input = { sourceId, targetId: selected.id };
      const res = entity === "customer" ? await mergeCustomers(input) : await mergeMedicines(input);
      if (res.error) {
        setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.saveFailed"));
        return;
      }
      toast.success(t("mergeSuccess", { target: selected.name }));
      handleOpenChange(false);
      if (entity === "customer") router.push(`/dashboard/customers/${selected.id}`);
      else router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("mergeTitle", { name: sourceName })}</DialogTitle>
          <DialogDescription>
            {t(entity === "customer" ? "mergeCustomerDescription" : "mergeMedicineDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Input
            autoFocus
            value={query}
            placeholder={t("mergeSearchPlaceholder")}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(null);
            }}
          />
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelected(r)}
                className={cn(
                  "flex flex-col items-start rounded-md border px-3 py-2 text-left text-sm transition-colors",
                  selected?.id === r.id ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/60",
                )}
              >
                <span className="font-medium">{r.name}</span>
                {r.detail ? <span className="text-xs text-muted-foreground">{r.detail}</span> : null}
              </button>
            ))}
            {query.trim().length >= 2 && results.length === 0 ? (
              <p className="px-1 text-xs text-muted-foreground">{t("mergeNoResults")}</p>
            ) : null}
          </div>
        </div>

        {selected ? (
          <p className="rounded-md bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-xs text-warning">
            {t("mergeWarning", { source: sourceName, target: selected.name })}
          </p>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isPending}>
            {t("back")}
          </Button>
          <Button variant="destructive" onClick={handleMerge} disabled={!selected || isPending} loading={isPending}>
            {isPending ? t("working") : t("mergeConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
