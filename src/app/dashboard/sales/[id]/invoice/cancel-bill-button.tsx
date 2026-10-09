"use client";

import { useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { ReasonConfirmDialog } from "@/components/reason-confirm-dialog";
import { cancelSale } from "@/lib/actions/corrections";
import { formatCurrency, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function CancelBillButton({
  saleId,
  saleNumber,
  total,
  className,
  size = "default",
}: {
  saleId: number;
  saleNumber: string;
  total: number;
  className?: string;
  size?: "default" | "sm";
}) {
  const t = useTranslations("Corrections");

  return (
    <ReasonConfirmDialog
      trigger={
        <Button
          type="button"
          variant="outline"
          size={size}
          className={cn(
            "gap-2 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive shadow-xs",
            className
          )}
        >
          <Ban className="h-4 w-4 shrink-0" /> {t("cancelBill")}
        </Button>
      }
      title={t("cancelBillTitle", { billNo: saleNumber })}
      description={t("cancelBillDescription", { amount: formatCurrency(total) })}
      confirmLabel={t("cancelBillConfirm")}
      successMessage={t("cancelBillSuccess")}
      onConfirm={(reason) => cancelSale({ saleId, reason })}
    />
  );
}

