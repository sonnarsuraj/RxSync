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

type Medicine = Parameters<typeof MedicineFormDialog>[0]["medicine"];

export function MedicineRowActions({ medicine }: { medicine: NonNullable<Medicine> }) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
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
        toast.error(t("errorDeleteFailed"));
      } else {
        setConfirmOpen(false);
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
          <DropdownMenuItem variant="destructive" onClick={() => setConfirmOpen(true)}>
            {t("deactivate")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <BatchesDialog
        medicineId={medicine.id}
        medicineName={medicine.name}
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
