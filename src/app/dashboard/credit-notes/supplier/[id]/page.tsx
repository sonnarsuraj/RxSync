import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PrintButton } from "@/app/dashboard/sales/[id]/invoice/print-button";

// Credit note for a Return to Supplier (supplier_returns, SRET-…): stock sent back without needing the original
// purchase. Same layout as the purchase debit note (credit-notes/purchase/[id]).

type Item = {
  quantity: number;
  unit_credit: number;
  credit_amount: number;
  reason: string;
  medicines: { name: string; hsn_code: string | null } | null;
  medicine_batches: { batch_no: string | null; expiry_date: string | null } | null;
};
type Party = { name: string; phone: string | null; address: string | null; gst_no?: string | null; gstin?: string | null; drug_license_no?: string | null };

const REASON: Record<string, string> = {
  expired: "Expired",
  near_expiry: "Near expiry",
  non_moving: "Not selling",
  damaged: "Damaged",
  other: "Other",
};

export default async function SupplierCreditNotePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const returnId = parseInt(id, 10);
  if (isNaN(returnId)) return notFound();

  const supabase = await createClient();
  const { data: note, error } = await supabase
    .from("supplier_returns")
    .select(
      `id, return_number, return_date, total_credit, reason,
       suppliers (id, name, phone, address, gst_no),
       stores (name, address, phone, gstin, drug_license_no),
       supplier_return_items (quantity, unit_credit, credit_amount, reason, medicines (name, hsn_code), medicine_batches (batch_no, expiry_date))`,
    )
    .eq("id", returnId)
    .order("id", { referencedTable: "supplier_return_items" })
    .single();
  if (error || !note) return notFound();

  const supplier = note.suppliers as unknown as (Party & { id: number }) | null;
  const store = note.stores as unknown as Party | null;
  const items = (note.supplier_return_items as unknown as Item[]) ?? [];
  const totalQty = items.reduce((s, i) => s + Number(i.quantity), 0);

  return (
    <>
      {/* Phone card view */}
      <div className="block min-h-dvh space-y-4 bg-gray-50 p-4 text-neutral-900 sm:hidden print:hidden">
        <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">Credit Note · Return to Supplier</span>
              <h1 className="text-xl font-bold text-gray-900">#{note.return_number}</h1>
              <p className="text-xs text-muted-foreground">{formatDate(note.return_date)}</p>
            </div>
            <div className="shrink-0 [&>button]:whitespace-nowrap">
              <PrintButton />
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Supplier</p>
          {supplier ? (
            <Link href={`/dashboard/suppliers/${supplier.id}`} className="block text-base font-bold text-gray-900 hover:underline">{supplier.name}</Link>
          ) : null}
          {supplier?.phone && <p className="text-xs text-gray-600">Ph: {supplier.phone}</p>}
          {supplier?.gst_no && <p className="text-xs font-medium text-gray-700">GSTIN: {supplier.gst_no}</p>}
          {note.reason && <p className="pt-1 text-xs text-gray-700">Note: <span className="italic">{note.reason}</span></p>}
        </div>

        <div className="space-y-2.5">
          <p className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Items returned ({items.length})</p>
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm">
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900">{idx + 1}. {item.medicines?.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[item.medicine_batches?.batch_no ? `Batch ${item.medicine_batches.batch_no}` : null, item.medicine_batches?.expiry_date ? `Exp ${formatDate(item.medicine_batches.expiry_date)}` : null, REASON[item.reason] ?? item.reason]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {item.quantity} × {formatCurrency(item.unit_credit)}
                </p>
              </div>
              <p className="shrink-0 text-base font-bold text-amber-700">{formatCurrency(item.credit_amount)}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-xl bg-gray-900 p-4 text-white shadow-md">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-gray-300">Total credit</span>
            <span className="text-[10px] text-gray-400">{totalQty} units</span>
          </div>
          <span className="text-2xl font-bold">{formatCurrency(note.total_credit)}</span>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: "@media print { @page { size: A4 portrait; margin: 8mm; } }" }} />
      {/* A4 sheet (desktop + print) */}
      <div className="hidden min-h-dvh overflow-x-auto bg-neutral-100 px-2 py-6 font-sans text-neutral-900 sm:block sm:px-4 sm:py-12 print:overflow-visible print:bg-white print:px-0 print:py-0">
        <div style={{ width: "794px", minWidth: "794px" }} className="a4-print-sheet relative mx-auto flex flex-col overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200/60 print:rounded-none print:shadow-none print:ring-0">
          <div className="absolute right-6 top-6 z-10 print:hidden">
            <PrintButton />
          </div>
          <div className="h-2 w-full bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 print:from-[#7a4a1f] print:to-[#7a4a1f]" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }} />

          <div className="flex flex-1 flex-col p-10">
            <header className="mb-8 flex items-start justify-between gap-6">
              <div className="max-w-sm space-y-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">From</h2>
                <p className="text-xl font-bold tracking-tight">{store?.name}</p>
                <div className="space-y-0.5 text-sm leading-relaxed text-neutral-500">
                  {store?.address && <p>{store.address}</p>}
                  {store?.gstin && <p>GSTIN: <span className="font-medium text-neutral-700">{store.gstin}</span></p>}
                  {store?.drug_license_no && <p>DL No: <span className="font-medium text-neutral-700">{store.drug_license_no}</span></p>}
                  {store?.phone && <p>Tel: <span className="font-medium text-neutral-700">{store.phone}</span></p>}
                </div>
              </div>
              <div className="text-right">
                <h2 className="mb-1 text-3xl font-black uppercase tracking-widest text-amber-200 print:text-amber-300">Credit Note</h2>
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Return to Supplier</p>
                <p className="mt-1 text-lg font-semibold text-neutral-800">#{note.return_number}</p>
                <p className="text-sm text-neutral-500">{formatDate(note.return_date)}</p>
              </div>
            </header>

            <div className="mb-8 grid grid-cols-2 gap-6">
              <div className="rounded-2xl border border-neutral-100 bg-neutral-50 p-5">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">To (Supplier)</h3>
                <p className="font-bold">{supplier?.name}</p>
                <div className="space-y-0.5 text-sm text-neutral-500">
                  {supplier?.address && <p>{supplier.address}</p>}
                  {supplier?.gst_no && <p>GSTIN: <span className="font-medium text-neutral-700">{supplier.gst_no}</span></p>}
                  {supplier?.phone && <p>Tel: <span className="font-medium text-neutral-700">{supplier.phone}</span></p>}
                </div>
              </div>
              {note.reason ? (
                <div className="rounded-2xl border border-neutral-100 bg-neutral-50 p-5">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Note</h3>
                  <p className="text-sm text-neutral-700">{note.reason}</p>
                </div>
              ) : null}
            </div>

            <div className="overflow-hidden rounded-2xl border border-neutral-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-100/80 text-neutral-600" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                  <tr className="text-xs uppercase tracking-wider">
                    <th className="w-10 px-3 py-3 text-center font-semibold">#</th>
                    <th className="px-3 py-3 font-semibold">Item</th>
                    <th className="px-3 py-3 font-semibold">Batch</th>
                    <th className="px-3 py-3 font-semibold">Expiry</th>
                    <th className="px-3 py-3 font-semibold">Reason</th>
                    <th className="px-3 py-3 text-center font-semibold">Qty</th>
                    <th className="px-3 py-3 text-right font-semibold">Rate</th>
                    <th className="px-3 py-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {items.map((item, idx) => (
                    <tr key={idx} className="break-inside-avoid">
                      <td className="px-3 py-3 text-center text-neutral-500">{idx + 1}</td>
                      <td className="px-3 py-3">
                        <p className="font-bold">{item.medicines?.name}</p>
                        {item.medicines?.hsn_code && <p className="text-xs text-neutral-400">HSN: {item.medicines.hsn_code}</p>}
                      </td>
                      <td className="px-3 py-3 text-neutral-700">{item.medicine_batches?.batch_no || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-neutral-700">{item.medicine_batches?.expiry_date ? formatDate(item.medicine_batches.expiry_date) : "—"}</td>
                      <td className="px-3 py-3 text-neutral-700">{REASON[item.reason] ?? item.reason}</td>
                      <td className="px-3 py-3 text-center font-semibold">{item.quantity}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right">{formatCurrency(item.unit_credit)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold">{formatCurrency(item.credit_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex justify-end">
              <div className="w-80 rounded-2xl bg-neutral-900 p-5 text-white shadow-md print:bg-black" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                <div className="flex items-end justify-between">
                  <span className="text-sm font-medium text-neutral-300">Total credit ({totalQty} units)</span>
                  <span className="text-3xl font-bold tracking-tight">{formatCurrency(note.total_credit)}</span>
                </div>
              </div>
            </div>

            <p className="mt-8 max-w-md text-xs text-neutral-400">
              Goods listed above returned to the supplier. The total has been reduced from the amount the store owes this supplier.
            </p>
            <div className="mt-12 flex justify-between text-xs text-neutral-500">
              <p className="border-t border-neutral-300 pt-2">Received by (supplier)</p>
              <p className="border-t border-neutral-300 pt-2">For {store?.name}</p>
            </div>
          </div>

          <div className="flex items-center justify-between bg-neutral-50 px-10 py-5 text-xs text-neutral-400 print:border-t print:border-neutral-100 print:bg-white">
            <p className="font-semibold text-neutral-600">Return to Supplier · Credit Note</p>
            <p>Generated by <span className="font-bold text-neutral-900">RxSync</span></p>
          </div>
        </div>
      </div>
    </>
  );
}
