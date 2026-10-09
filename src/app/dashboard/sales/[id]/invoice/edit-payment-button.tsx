"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { EditSalePaymentDialog } from "@/app/dashboard/daily-collection/edit-sale-payment-dialog";

export function EditPaymentButton({ saleId }: { saleId: number }) {
  const t = useTranslations("Billing");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow transition-colors hover:bg-neutral-50"
      >
        <Pencil className="h-4 w-4" /> {t("editPaymentButton")}
      </button>
      {/* The dialog loads the bill fresh every time it opens. */}
      <EditSalePaymentDialog saleId={saleId} open={open} onOpenChange={setOpen} />
    </>
  );
}
