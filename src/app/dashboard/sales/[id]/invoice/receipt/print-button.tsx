"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

export function ReceiptPrintButton({ saleId }: { saleId: number }) {
  return (
    <>
      <Link
        href={`/dashboard/sales/${saleId}/invoice`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> A4 Invoice
      </Link>
      <button
        onClick={() => window.print()}
        type="button"
        className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
      >
        <Printer className="h-4 w-4" /> Print Receipt
      </button>
    </>
  );
}
