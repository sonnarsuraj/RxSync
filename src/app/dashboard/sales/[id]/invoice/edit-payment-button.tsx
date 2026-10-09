"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditSalePaymentDialog } from "@/app/dashboard/daily-collection/edit-sale-payment-dialog";
import { cn } from "@/lib/utils";

export function EditPaymentButton({
  saleId,
  className,
  size = "default",
}: {
  saleId: number;
  className?: string;
  size?: "default" | "sm";
}) {
  const t = useTranslations("Billing");
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setOpen(true)}
        className={cn("gap-2 shadow-xs", className)}
      >
        <Pencil className="h-4 w-4 shrink-0" /> {t("editPaymentButton")}
      </Button>
      {/* The dialog loads the bill fresh every time it opens. */}
      <EditSalePaymentDialog saleId={saleId} open={open} onOpenChange={setOpen} />
    </>
  );
}

