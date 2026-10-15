import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, numberToWords } from "@/lib/utils";
import { PrintButton } from "@/app/dashboard/sales/[id]/invoice/print-button";
import { round2 } from "@/lib/utils";

// Your company's legal details for the tax invoice. Set these in the environment (never guess a
// GSTIN): COMPANY_LEGAL_NAME, COMPANY_GSTIN, COMPANY_ADDRESS, COMPANY_SAC. Until COMPANY_GSTIN is set the
// document stays a "Payment Receipt" (it still shows the GST split), because only a GST-registered supplier
// may issue a tax invoice.
const COMPANY = {
  name: process.env.COMPANY_LEGAL_NAME || "RxSync",
  gstin: process.env.COMPANY_GSTIN || "",
  address: process.env.COMPANY_ADDRESS || "",
  sac: process.env.COMPANY_SAC || "",
};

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
    .select("receipt_number, store_id, store_name, amount, gst_percent, method, paid_on, period_start, period_end, reference, note, voided_at, void_reason, created_at")
    .eq("id", paymentId)
    .maybeSingle();
  if (!p) notFound();

  const amount = Number(p.amount);
  const gstPercent = Number(p.gst_percent ?? 0);
  // gst_percent > 0 means the recorded amount INCLUDES that GST.
  const taxable = gstPercent > 0 ? round2(amount / (1 + gstPercent / 100)) : amount;
  const gstAmount = gstPercent > 0 ? round2(amount - taxable) : 0;
  const isTaxInvoice = gstPercent > 0 && !!COMPANY.gstin;

  // The customer's GSTIN, if they have one on their store profile (RLS: owner of that store or an admin).
  let customerGstin: string | null = null;
  if (p.store_id) {
    const { data: store } = await supabase.from("stores").select("gstin").eq("id", p.store_id).maybeSingle();
    customerGstin = store?.gstin ?? null;
  }

  // This page opens outside the dashboard shell (new tab or an email link), so it carries its own way back.
  const viewer = await getCurrentProfile(true);
  const isAdmin = viewer?.role === "platform_admin";
  const backHref = isAdmin ? "/admin/payments" : "/dashboard/settings?tab=subscription";

  return (
    <div className="min-h-dvh bg-gray-100 py-10 print:bg-white print:py-0 text-neutral-900">
      <div className="mx-auto mb-3 flex max-w-[640px] items-center justify-between px-4 print:hidden">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
        >
          <ArrowLeft className="size-3.5" />
          {isAdmin ? "Back to Payments" : "Back to Plan & billing"}
        </Link>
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
            <p className="text-2xl font-bold text-emerald-800">{COMPANY.name}</p>
            <p className="text-xs text-gray-600">Pharmacy management software · support.rxsync@gmail.com</p>
            {COMPANY.address ? <p className="text-xs text-gray-600">{COMPANY.address}</p> : null}
            {COMPANY.gstin ? <p className="text-xs text-gray-600">GSTIN: {COMPANY.gstin}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-sm font-bold uppercase tracking-wider">{isTaxInvoice ? "Tax Invoice / Receipt" : "Payment Receipt"}</p>
            <p className="text-xs text-gray-600">{p.receipt_number}</p>
            <p className="text-xs text-gray-600">Date: {formatDate(p.paid_on)}</p>
          </div>
        </div>

        <div className="mt-5 space-y-2 text-sm">
          <Row label="Received from" value={p.store_name} />
          {customerGstin ? <Row label="Customer GSTIN" value={customerGstin} /> : null}
          <Row label="Towards" value={`RxSync Pro subscription, ${formatDate(p.period_start)} – ${formatDate(p.period_end)}`} />
          <Row label="Payment method" value={METHOD_LABEL[p.method] ?? p.method} />
          {p.reference ? <Row label="Reference / UTR" value={p.reference} /> : null}
          {p.note ? <Row label="Note" value={p.note} /> : null}
        </div>

        {gstPercent > 0 ? (
          <div className="mt-5 space-y-1 rounded-md border border-gray-200 px-4 py-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Taxable value{COMPANY.sac ? ` (SAC ${COMPANY.sac})` : ""}</span>
              <span className="font-medium">{formatCurrency(taxable)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">GST @ {gstPercent}% (CGST + SGST, or IGST, as applicable)</span>
              <span className="font-medium">{formatCurrency(gstAmount)}</span>
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between rounded-md bg-emerald-50 px-4 py-3">
          <span className="text-sm font-semibold">{gstPercent > 0 ? "Total received (incl. GST)" : "Amount received"}</span>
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
