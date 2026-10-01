"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Combine, EyeOff, Eye, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MergeIntoDialog } from "@/components/merge-into-dialog";
import { setCustomerActive } from "@/lib/actions/corrections";

export function CustomerManageActions({
  customerId,
  customerName,
  isActive,
  canMerge,
}: {
  customerId: number;
  customerName: string;
  isActive: boolean;
  canMerge: boolean;
}) {
  const t = useTranslations("Corrections");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggleActive() {
    startTransition(async () => {
      const res = await setCustomerActive(customerId, !isActive);
      if (res.error) {
        toast.error(t("errors.saveFailed"));
        return;
      }
      if (isActive) {
        // Undo right in the toast — deactivating is the kind of click that's
        // easy to make by mistake.
        toast.success(t("customerDeactivated"), {
          action: {
            label: t("undo"),
            onClick: () => {
              void setCustomerActive(customerId, true);
            },
          },
        });
      } else {
        toast.success(t("customerReactivated"));
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="outline" size="icon" disabled={isPending} title={t("moreActions")}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={toggleActive}>
            {isActive ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {isActive ? t("deactivateCustomer") : t("reactivateCustomer")}
          </DropdownMenuItem>
          {canMerge ? (
            <DropdownMenuItem variant="destructive" onClick={() => setMergeOpen(true)}>
              <Combine className="h-4 w-4" />
              {t("mergeIntoAnother")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canMerge ? (
        <MergeIntoDialog
          entity="customer"
          sourceId={customerId}
          sourceName={customerName}
          open={mergeOpen}
          onOpenChange={setMergeOpen}
        />
      ) : null}
    </>
  );
}
