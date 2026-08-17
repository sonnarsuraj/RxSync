"use client";

import { Printer, MessageCircle, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

export function ReceiptPrintActions({
  customerId,
  customerName,
  customerPhone,
  voucherNo,
  date,
  amount,
  balanceAfter,
}: {
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  voucherNo: string;
  date: string;
  amount: number;
  balanceAfter: number;
}) {
  const handlePrint = () => {
    window.print();
  };

  const balanceText =
    balanceAfter > 0
      ? `Remaining Due: ₹${balanceAfter.toFixed(2)}`
      : balanceAfter < 0
        ? `Advance Balance: ₹${Math.abs(balanceAfter).toFixed(2)}`
        : "All dues fully cleared";

  const message = `Hello ${customerName},\nThank you for your payment of ₹${amount.toFixed(2)} on ${date}.\nReceipt Voucher No: ${voucherNo}\n${balanceText}\n\nThank you for doing business with us!`;

  const whatsappUrl = buildWhatsAppShareUrl(customerPhone ?? "", message);

  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <Link
        href={`/dashboard/customers/${customerId}`}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Customer
      </Link>
      <button
        onClick={handlePrint}
        type="button"
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <Printer className="h-4 w-4" /> Print Receipt Voucher
      </button>
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-700"
      >
        <MessageCircle className="h-4 w-4" /> Share on WhatsApp
      </a>
    </div>
  );
}
