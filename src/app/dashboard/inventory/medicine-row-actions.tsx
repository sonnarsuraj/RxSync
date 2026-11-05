"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { BatchesDialog } from "./batches-dialog";
import { StockAdjustmentDialog } from "./stock-adjustment-dialog";
import { deactivateMedicine } from "@/lib/actions/medicines";
import { reactivateMedicine } from "@/lib/actions/corrections";
import { MergeIntoDialog } from "@/components/merge-into-dialog";

type Medicine = Parameters<typeof MedicineFormDialog>[0]["medicine"];

export function MedicineRowActions({
  medicine,
  canEdit = false,
}: {
  medicine: NonNullable<Medicine>;
  canEdit?: boolean;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const tc = useTranslations("Corrections");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [batchesOpen, setBatchesOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleDeactivate() {
    // Stay open through the request (Cancel/Confirm disabled, spinner on
    // Confirm) instead of closing immediately — closing before the action
    // resolves left the click looking like a no-op on a slow connection,
    // with only a toast (or nothing, on success) appearing afterward.
    startTransition(async () => {
      const result = await deactivateMedicine(medicine.id);
      if (result.error) {
        toast.error(result.error === "hasStock" ? t("errorDeactivateHasStock") : t("errorDeleteFailed"));
      } else {
        setConfirmOpen(false);
        toast.success(tc("medicineDeactivated"), {
          action: {
            label: tc("undo"),
            onClick: () => {
              void reactivateMedicine(medicine.id);
            },
          },
        });
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" disabled={isPending}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setBatchesOpen(true)}>
            {t("viewBatches")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setAdjustOpen(true)}>
            {t("adjustStock")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            {tCommon("edit")}
          </DropdownMenuItem>
          {canEdit ? (
            <DropdownMenuItem onClick={() => setMergeOpen(true)}>{tc("mergeIntoAnother")}</DropdownMenuItem>
          ) : null}
          <DropdownMenuItem variant="destructive" onClick={() => setConfirmOpen(true)}>
            {t("deactivate")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <BatchesDialog
        medicineId={medicine.id}
        medicineName={medicine.name}
        canEdit={canEdit}
        open={batchesOpen}
        onOpenChange={setBatchesOpen}
      />
      <StockAdjustmentDialog
        medicineId={medicine.id}
        medicineName={medicine.name}
        unitLabel={medicine.unit_label}
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
      />
      <MedicineFormDialog medicine={medicine} open={editOpen} onOpenChange={setEditOpen} />
      {canEdit ? (
        <MergeIntoDialog
          entity="medicine"
          sourceId={medicine.id}
          sourceName={medicine.name}
          open={mergeOpen}
          onOpenChange={setMergeOpen}
        />
      ) : null}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deactivate")}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmDeactivate")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" loading={isPending} onClick={handleDeactivate}>
              {t("deactivate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
