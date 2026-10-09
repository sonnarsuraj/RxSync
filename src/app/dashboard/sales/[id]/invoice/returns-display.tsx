"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setReturnsDisplay } from "@/lib/actions/sale-returns";

export type ReturnsDisplay = "clean" | "marked";

function useSaveDisplay(saleId: number) {
  const t = useTranslations("SaleReturn");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const save = (mode: ReturnsDisplay, onDone?: () => void) =>
    startTransition(async () => {
      const result = await setReturnsDisplay({ saleId, mode });
      if (result.error) {
        toast.error(t("errors.saveFailed"));
        return;
      }
      toast.success(t("displayUpdated"));
      onDone?.();
      router.refresh();
    });
  return { save, isPending };
}

/**
 * Asked right after a return is saved: should the printed/shared invoice
 * show the return, or just the updated bill? Display only — money, credit
 * notes and reports are the same either way.
 */
export function ReturnsDisplayChoiceDialog({
  saleId,
  open,
  onOpenChange,
  current,
}: {
  saleId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: ReturnsDisplay;
}) {
  const t = useTranslations("SaleReturn");
  const [choice, setChoice] = useState<ReturnsDisplay>(current);
  const { save, isPending } = useSaveDisplay(saleId);

  const options: { value: ReturnsDisplay; title: string; hint: string }[] = [
    { value: "clean", title: t("displayClean"), hint: t("displayCleanHint") },
    { value: "marked", title: t("displayMarked"), hint: t("displayMarkedHint") },
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="w-[95vw] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("displayTitle")}</DialogTitle>
          <DialogDescription>{t("displayDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {options.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border p-3",
                choice === option.value ? "border-primary bg-primary/5" : "border-border",
              )}
            >
              <input
                type="radio"
                name={`returns-display-${saleId}`}
                className="mt-1"
                checked={choice === option.value}
                onChange={() => setChoice(option.value)}
              />
              <span>
                <span className="block text-sm font-semibold">{option.title}</span>
                <span className="block text-xs text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">{t("displayGstNote")}</p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
            {t("displayKeep")}
          </Button>
          <Button
            type="button"
            disabled={isPending}
            loading={isPending}
            onClick={() => (choice === current ? onOpenChange(false) : save(choice, () => onOpenChange(false)))}
          >
            {t("displaySave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** On-screen switch (never printed) to change how the invoice shows returns later. */
export function ReturnsDisplayToggle({ saleId, current }: { saleId: number; current: ReturnsDisplay }) {
  const t = useTranslations("SaleReturn");
  const { save, isPending } = useSaveDisplay(saleId);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
      <span className="text-muted-foreground">{t("toggleLabel")}</span>
      <div className="inline-flex overflow-hidden rounded-md border border-border">
        {(["clean", "marked"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            disabled={isPending || current === mode}
            onClick={() => save(mode)}
            className={cn(
              "px-3 py-1.5 font-medium transition-colors",
              current === mode ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
            )}
          >
            {mode === "clean" ? t("displayClean") : t("displayMarked")}
          </button>
        ))}
      </div>
    </div>
  );
}
