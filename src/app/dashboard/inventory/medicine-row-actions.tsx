"use client";

import { useTransition } from "react";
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

  function handleDeactivate() {
    if (!confirm(t("confirmDeactivate"))) return;
    startTransition(async () => {
      const result = await deactivateMedicine(medicine.id);
      if (result.error) toast.error(t("errorDeleteFailed"));
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" disabled={isPending}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <BatchesDialog
          medicineId={medicine.id}
          medicineName={medicine.name}
          trigger={
            <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
              {t("viewBatches")}
            </DropdownMenuItem>
          }
        />
        <MedicineFormDialog
          medicine={medicine}
          trigger={
            <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
              {tCommon("edit")}
            </DropdownMenuItem>
          }
        />
        <DropdownMenuItem variant="destructive" onSelect={handleDeactivate}>
          {t("deactivate")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
