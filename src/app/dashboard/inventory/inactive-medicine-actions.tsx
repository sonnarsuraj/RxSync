"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MergeIntoDialog } from "@/components/merge-into-dialog";
import { reactivateMedicine } from "@/lib/actions/corrections";

export function InactiveMedicineActions({
  medicineId,
  medicineName,
}: {
  medicineId: number;
  medicineName: string;
}) {
  const t = useTranslations("Corrections");
  const router = useRouter();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleReactivate() {
    startTransition(async () => {
      const res = await reactivateMedicine(medicineId);
      if (res.error) {
        toast.error(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.saveFailed"));
        // Same name already active: merging is the fix, so offer it directly.
        if (res.error === "activeNameConflict") setMergeOpen(true);
        return;
      }
      toast.success(t("medicineReactivated"));
      router.refresh();
    });
  }

  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="outline" onClick={handleReactivate} disabled={isPending}>
        {t("reactivate")}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setMergeOpen(true)} disabled={isPending}>
        {t("mergeIntoAnother")}
      </Button>
      <MergeIntoDialog
        entity="medicine"
        sourceId={medicineId}
        sourceName={medicineName}
        open={mergeOpen}
        onOpenChange={setMergeOpen}
      />
    </div>
  );
}
