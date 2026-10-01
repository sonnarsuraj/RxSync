import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, numberToWords } from "@/lib/utils";
import { PrintButton } from "@/app/dashboard/sales/[id]/invoice/print-button";

const METHOD_LABEL: Record<string, string> = {
  upi: "UPI",
  bank_transfer: "Bank transfer",
  cash: "Cash",
  cheque: "Cheque",
  gateway: "Online (gateway)",
  other: "Other",
};

/**
 * Receipt for an RxSync subscription payment. Lives outside /dashboard and
 * /admin because both sides open it: the platform admin (any receipt) and
 * the store's owner (their own) — RLS on subscription_payments decides,
 * anyone else just gets a 404.
 */
export default async function SubscriptionReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const paymentId = Number(id);
  if (!Number.isInteger(paymentId)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: p } = await supabase
    .from("subscription_payments")
    .select("receipt_number, store_name, amount, method, paid_on, period_start, period_end, reference, note, voided_at, void_reason, created_at")
    .eq("id", paymentId)
    .maybeSingle();
  if (!p) notFound();

  const amount = Number(p.amount);

  return (
    <div className="min-h-screen bg-gray-100 py-10 print:bg-white print:py-0 text-neutral-900">
      <div className="mx-auto mb-3 flex max-w-[640px] justify-end px-4 print:hidden">
        <PrintButton />
      </div>
      <div className="relative mx-auto max-w-[640px] border border-gray-300 bg-white p-8 shadow-xl print:border-none print:shadow-none">
        {p.voided_at ? (
          <div className="mb-4 rounded-md border-2 border-red-600 bg-red-50 px-4 py-2 text-center text-red-700">
            <p className="font-bold uppercase tracking-widest">Void</p>
            <p className="text-xs">{p.void_reason}</p>
          </div>
        ) : null}

        <div className="flex items-start justify-between border-b border-gray-300 pb-4">
          <div>
            <p className="text-2xl font-bold text-emerald-800">RxSync</p>
            <p className="text-xs text-gray-600">Pharmacy management software · support.rxsync@gmail.com</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold uppercase tracking-wider">Payment Receipt</p>
            <p className="text-xs text-gray-600">{p.receipt_number}</p>
            <p className="text-xs text-gray-600">Date: {formatDate(p.paid_on)}</p>
          </div>
        </div>

        <div className="mt-5 space-y-2 text-sm">
          <Row label="Received from" value={p.store_name} />
          <Row label="Towards" value={`RxSync Pro subscription, ${formatDate(p.period_start)} – ${formatDate(p.period_end)}`} />
          <Row label="Payment method" value={METHOD_LABEL[p.method] ?? p.method} />
          {p.reference ? <Row label="Reference / UTR" value={p.reference} /> : null}
          {p.note ? <Row label="Note" value={p.note} /> : null}
        </div>

        <div className="mt-6 flex items-center justify-between rounded-md bg-emerald-50 px-4 py-3">
          <span className="text-sm font-semibold">Amount received</span>
          <span className="text-xl font-bold text-emerald-800">{formatCurrency(amount)}</span>
        </div>
        <p className="mt-2 text-xs text-gray-600">In words: Rupees {numberToWords(amount)} only</p>

        <p className="mt-10 border-t border-gray-200 pt-3 text-center text-[11px] text-gray-500">
          This is a computer-generated receipt. Thank you for choosing RxSync.
        </p>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <span className="w-36 shrink-0 text-gray-500">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
