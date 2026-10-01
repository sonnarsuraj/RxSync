"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { EditSalePaymentDialog } from "@/app/dashboard/daily-collection/edit-sale-payment-dialog";

type PaymentMode = "cash" | "card" | "upi" | "credit";

export function EditPaymentButton({
  saleId,
  total,
  currentMode,
  currentAmountPaid,
  currentCustomerId,
  currentCustomerName,
}: {
  saleId: number;
  total: number;
  currentMode: PaymentMode;
  currentAmountPaid: number;
  currentCustomerId: number | null;
  currentCustomerName: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow transition-colors hover:bg-neutral-50"
      >
        <Pencil className="h-4 w-4" /> Edit Payment
      </button>
      {/* Keyed on `open` so each opening remounts with the sale's current
          values — the dialog seeds its state only on mount, and this button
          keeps it mounted, so a cancelled edit would otherwise reappear. */}
      <EditSalePaymentDialog
        key={String(open)}
        saleId={saleId}
        total={total}
        currentMode={currentMode}
        currentAmountPaid={currentAmountPaid}
        currentCustomerId={currentCustomerId}
        currentCustomerName={currentCustomerName}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
