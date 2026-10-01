"use client";

import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReasonConfirmDialog } from "@/components/reason-confirm-dialog";
import { undoStockAdjustment } from "@/lib/actions/corrections";

export function UndoAdjustmentButton({
  adjustmentId,
  medicineName,
  quantityDelta,
}: {
  adjustmentId: number;
  medicineName: string;
  quantityDelta: number;
}) {
  const t = useTranslations("Corrections");
  return (
    <ReasonConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="icon"
          title={t("undoAdjustment")}
          className="h-7 w-7 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </Button>
      }
      title={t("undoAdjustmentTitle", { name: medicineName })}
      description={t("undoAdjustmentDescription", {
        change: `${quantityDelta > 0 ? "+" : ""}${quantityDelta}`,
        reverse: `${quantityDelta > 0 ? "" : "+"}${-quantityDelta}`,
      })}
      confirmLabel={t("undoAdjustment")}
      successMessage={t("undoAdjustmentSuccess")}
      onConfirm={(reason) => undoStockAdjustment({ adjustmentId, reason })}
    />
  );
}
