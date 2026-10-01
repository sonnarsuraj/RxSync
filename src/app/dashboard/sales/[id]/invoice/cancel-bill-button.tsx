"use client";

import { useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { ReasonConfirmDialog } from "@/components/reason-confirm-dialog";
import { cancelSale } from "@/lib/actions/corrections";
import { formatCurrency } from "@/lib/utils";

export function CancelBillButton({
  saleId,
  saleNumber,
  total,
}: {
  saleId: number;
  saleNumber: string;
  total: number;
}) {
  const t = useTranslations("Corrections");

  return (
    <ReasonConfirmDialog
      trigger={
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 shadow transition-colors hover:bg-red-50"
        >
          <Ban className="h-4 w-4" /> {t("cancelBill")}
        </button>
      }
      title={t("cancelBillTitle", { billNo: saleNumber })}
      description={t("cancelBillDescription", { amount: formatCurrency(total) })}
      confirmLabel={t("cancelBillConfirm")}
      successMessage={t("cancelBillSuccess")}
      onConfirm={(reason) => cancelSale({ saleId, reason })}
    />
  );
}
