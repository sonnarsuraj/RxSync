"use client";

import { useRouter } from "next/navigation";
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
import { deletePurchase } from "@/lib/actions/purchases";
import { PurchaseReturnDialog } from "./purchase-return-dialog";
import { EditPurchaseDetailsDialog } from "./edit-purchase-details-dialog";

export function PurchaseRowActions({
  purchaseId,
  supplierId,
  invoiceNumber,
  purchaseDate,
}: {
  purchaseId: number;
  supplierId: number | null;
  invoiceNumber: string | null;
  purchaseDate: string;
}) {
  const t = useTranslations("Purchases");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);

  function handleDelete() {
    setConfirmOpen(false);
    startTransition(async () => {
      const result = await deletePurchase(purchaseId);
      if (result.error === "stockAlreadySold") {
        toast.error(
          result.medicineName
            ? t("errorStockAlreadySoldNamed", { medicine: result.medicineName })
            : t("errorStockAlreadySold"),
        );
        return;
      }
      if (result.error) {
        toast.error(t("errorDeleteFailed"));
        return;
      }
      toast.success(t("purchaseDeleted"));
      router.refresh();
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
          <DropdownMenuItem onClick={() => router.push(`/dashboard/purchases/${purchaseId}/edit`)}>
            {tCommon("edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setEditDetailsOpen(true)}>
            {t("editDetails")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setReturnOpen(true)}>
            {t("returnToStockist")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirmOpen(true)}>
            {tCommon("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PurchaseReturnDialog purchaseId={purchaseId} open={returnOpen} onOpenChange={setReturnOpen} />
      <EditPurchaseDetailsDialog
        purchaseId={purchaseId}
        supplierId={supplierId}
        invoiceNumber={invoiceNumber}
        purchaseDate={purchaseDate}
        open={editDetailsOpen}
        onOpenChange={setEditDetailsOpen}
      />
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tCommon("delete")}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmDelete")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleDelete}>
              {tCommon("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
