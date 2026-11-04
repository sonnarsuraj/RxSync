"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyReorderLevels, getReorderSuggestions, type ReorderSuggestion } from "@/lib/actions/reorder-levels";

/** Suggests a reorder level for medicines that have none, from the last 30 days of sales. Nothing is saved until the owner applies. */
export function SuggestReorderDialog({ trigger }: { trigger: React.ReactElement }) {
  const t = useTranslations("Inventory");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ReorderSuggestion[] | null>(null);
  const [levels, setLevels] = useState<Record<number, string>>({});
  const [pending, startTransition] = useTransition();

  async function load() {
    setLoading(true);
    setItems(null);
    try {
      const res = await getReorderSuggestions();
      if (res.error) {
        toast.error(t("reorderLoadFailed"));
        setItems([]);
        return;
      }
      setItems(res.items);
      setLevels(Object.fromEntries(res.items.map((i) => [i.medicineId, String(i.suggested)])));
    } catch {
      toast.error(t("reorderLoadFailed"));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  const chosen = (items ?? [])
    .map((i) => ({ medicineId: i.medicineId, level: Math.floor(Number(levels[i.medicineId])) }))
    .filter((l) => Number.isFinite(l.level) && l.level >= 1);

  function apply() {
    startTransition(async () => {
      const res = await applyReorderLevels(chosen);
      if (res.error) {
        toast.error(t("reorderSaveFailed"));
        return;
      }
      toast.success(t("reorderSaved", { count: res.saved }));
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <div className="shrink-0 border-b border-border p-5 pr-12">
          <DialogHeader>
            <DialogTitle>{t("reorderTitle")}</DialogTitle>
            <DialogDescription>{t("reorderDescription")}</DialogDescription>
          </DialogHeader>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading || items === null ? (
            <p className="text-sm text-muted-foreground">{t("reorderLoading")}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("reorderNone")}</p>
          ) : (
            <div className="rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("reorderMedicine")}</TableHead>
                    <TableHead className="text-right">{t("reorderSold")}</TableHead>
                    <TableHead className="w-28 text-right">{t("reorderLevelCol")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((i) => (
                    <TableRow key={i.medicineId}>
                      <TableCell className="max-w-[16rem] truncate">{i.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.sold}</TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={levels[i.medicineId] ?? ""}
                          onChange={(e) => setLevels((prev) => ({ ...prev, [i.medicineId]: e.target.value }))}
                          className="h-8 w-24 text-right"
                          aria-label={`${t("reorderLevelCol")}: ${i.name}`}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <DialogFooter className="shrink-0 border-t border-border p-4 sm:px-6">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t("reorderCancel")}
          </Button>
          <Button type="button" onClick={apply} disabled={pending || chosen.length === 0} loading={pending}>
            {t("reorderApply", { count: chosen.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
