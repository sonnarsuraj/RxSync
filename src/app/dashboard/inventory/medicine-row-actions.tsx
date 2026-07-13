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
import { Button } from "@/components/ui/button";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { BatchesDialog } from "./batches-dialog";
import { deactivateMedicine } from "@/lib/actions/medicines";

type Medicine = Parameters<typeof MedicineFormDialog>[0]["medicine"];

export function MedicineRowActions({ medicine }: { medicine: NonNullable<Medicine> }) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const [isPending, startTransition] = useTransition();
  const [batchesOpen, setBatchesOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  function handleDeactivate() {
    if (!confirm(t("confirmDeactivate"))) return;
    startTransition(async () => {
      const result = await deactivateMedicine(medicine.id);
      if (result.error) toast.error(t("errorDeleteFailed"));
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
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            {tCommon("edit")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={handleDeactivate}>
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
      <MedicineFormDialog medicine={medicine} open={editOpen} onOpenChange={setEditOpen} />
    </>
  );
}
