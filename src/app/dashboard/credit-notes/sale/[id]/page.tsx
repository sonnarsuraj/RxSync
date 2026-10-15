import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PrintButton } from "@/app/dashboard/sales/[id]/invoice/print-button";

type ReturnItem = {
  quantity: number;
  refund_amount: number;
  medicines: { name: string; hsn_code: string | null } | null;
};

export default async function SaleCreditNotePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const returnId = parseInt(params.id, 10);
  if (isNaN(returnId)) return notFound();

  const supabase = await createClient();
  const { data: creditNote, error } = await supabase
    .from("sale_returns")
    .select(
      `
      id, return_number, return_date, total_refund, reason,
      sales (
        id, sale_number, sale_date,
        customers (name, phone, address),
        stores (name, address, phone, gstin)
      ),
      sale_return_items (
        quantity, refund_amount,
        medicines (name, hsn_code)
      )
    `,
    )
    .eq("id", returnId)
    .single();

  if (error || !creditNote) return notFound();

  const sale = creditNote.sales as unknown as {
    id: number;
    sale_number: string;
    sale_date: string;
    customers: { name: string; phone: string | null; address: string | null } | null;
    stores: { name: string; address: string | null; phone: string | null; gstin: string | null } | null;
  } | null;
  const items = (creditNote.sale_return_items as unknown as ReturnItem[]) || [];
  const store = sale?.stores ?? null;
  const customer = sale?.customers ?? null;

  return (
    <>
      {/* Mobile Smartphone Card View (< sm) */}
      <div className="block sm:hidden print:hidden p-4 space-y-4 bg-gray-50 min-h-dvh text-neutral-900">
        <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between pb-2 border-b border-gray-100">
            <Link
              href={sale ? `/dashboard/sales/${sale.id}/invoice` : "/dashboard/daily-collection"}
              className="group inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-900 transition-colors py-1 -ml-1 px-1.5 rounded-md hover:bg-neutral-100 active:scale-95 touch-manipulation"
            >
              <ArrowLeft className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5" />
              <span>{sale ? `Back to Bill #${sale.sale_number}` : "Back to Bills"}</span>
            </Link>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-600">Credit Note</span>
              <h1 className="text-xl font-bold text-gray-900">#{creditNote.return_number}</h1>
              <p className="text-xs text-muted-foreground">{formatDate(creditNote.return_date)}</p>
            </div>
            <div className="shrink-0 [&>button]:whitespace-nowrap">
              <PrintButton />
            </div>
          </div>

          {sale && (
            <p className="text-xs text-gray-600 border-t border-gray-100 pt-2">
              Against Sale: <Link href={`/dashboard/sales/${sale.id}/invoice`} className="font-semibold text-primary hover:underline">#{sale.sale_number}</Link>
            </p>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer</p>
          <p className="font-bold text-base text-gray-900">{customer?.name || "Walk-in Customer"}</p>
          {customer?.phone && <p className="text-xs text-gray-600">Ph: {customer.phone}</p>}
          {creditNote.reason && <p className="text-xs text-gray-700 pt-1">Reason: <span className="italic">{creditNote.reason}</span></p>}
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">Returned Items ({items.length})</p>
          {items.map((item, idx) => (
            <div key={idx} className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm flex items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-gray-900">{idx + 1}. {item.medicines?.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">Qty Returned: <span className="font-semibold text-gray-800">{item.quantity}</span></p>
              </div>
              <p className="font-bold text-base text-rose-700">{formatCurrency(item.refund_amount)}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-gray-900 text-white p-4 shadow-md flex justify-between items-center">
          <div>
            <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider block">Total Credited</span>
            <span className="text-[10px] text-gray-400">Customer Refund</span>
          </div>
          <span className="text-2xl font-bold">{formatCurrency(creditNote.total_refund)}</span>
        </div>
      </div>

      {/* Same A4 page box as the tax invoice; .a4-print-sheet (globals.css) scales the 794px sheet to fit it. */}
      <style dangerouslySetInnerHTML={{ __html: "@media print { @page { size: A4 portrait; margin: 8mm; } }" }} />
      {/* Desktop & Print A4 Document View (sm: and above) */}
      <div className="hidden sm:block min-h-dvh bg-neutral-100 py-6 sm:py-12 px-2 sm:px-4 print:py-0 print:px-0 print:bg-white overflow-x-auto print:overflow-visible font-sans text-neutral-900">
        <div style={{ width: "794px", minWidth: "794px" }} className="mx-auto mb-3 flex items-center justify-between print:hidden">
          <Link
            href={sale ? `/dashboard/sales/${sale.id}/invoice` : "/dashboard/daily-collection"}
            className="group inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 shadow-xs transition-colors"
          >
            <ArrowLeft className="size-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5" />
            <span>{sale ? `Back to Bill #${sale.sale_number}` : "Back to Bills"}</span>
          </Link>
        </div>

        <div style={{ width: "794px", minWidth: "794px" }} className="a4-print-sheet mx-auto bg-white shadow-2xl ring-1 ring-neutral-200/60 print:shadow-none print:ring-0 relative flex flex-col overflow-hidden rounded-xl print:rounded-none">
        <div className="absolute top-6 right-6 print:hidden z-10">
          <PrintButton />
        </div>


        <div className="h-2 w-full bg-gradient-to-r from-rose-600 via-red-600 to-orange-600 print:from-[#7a1f1f] print:to-[#7a1f1f]" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }} />

        <div className="p-12 flex-1 flex flex-col">
          <header className="flex justify-between items-start mb-12">
            <div className="space-y-4 max-w-sm">
              <h1 className="text-2xl font-bold tracking-tight text-neutral-900">{store?.name || "RxSync Pharmacy"}</h1>
              <div className="text-neutral-500 text-sm space-y-1 leading-relaxed">
                {store?.address && <p>{store.address}</p>}
                {store?.gstin && (
                  <p>
                    GSTIN: <span className="font-medium text-neutral-700">{store.gstin}</span>
                  </p>
                )}
                {store?.phone && (
                  <p>
                    Tel: <span className="font-medium text-neutral-700">{store.phone}</span>
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-4xl font-black uppercase tracking-widest text-rose-200 print:text-rose-300 mb-2">Credit Note</h2>
              <p className="text-lg font-semibold text-neutral-800">#{creditNote.return_number}</p>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-8 mb-12">
            <div className="bg-neutral-50 rounded-2xl p-6 border border-neutral-100">
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-4">Customer</h3>
              {customer ? (
                <div className="text-sm text-neutral-600 leading-relaxed space-y-1">
                  <p className="font-bold text-base text-neutral-900 mb-2">{customer.name}</p>
                  {customer.address && <p className="whitespace-pre-wrap">{customer.address}</p>}
                  {customer.phone && (
                    <p className="pt-2">
                      Tel: <span className="font-medium text-neutral-800">{customer.phone}</span>
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-neutral-600 font-bold">Walk-in Customer</p>
              )}
            </div>
            <div className="bg-neutral-50 rounded-2xl p-6 border border-neutral-100">
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-4">Return Details</h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-neutral-200/60">
                  <tr>
                    <td className="py-2 text-neutral-500">Return Date</td>
                    <td className="py-2 text-right font-medium text-neutral-900">{formatDate(creditNote.return_date)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-500">Against Invoice</td>
                    <td className="py-2 text-right font-medium text-neutral-900">
                      {sale ? (
                        <Link href={`/dashboard/sales/${sale.id}/invoice`} target="_blank" className="hover:underline">
                          #{sale.sale_number}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                  {creditNote.reason && (
                    <tr>
                      <td className="py-2 text-neutral-500">Reason</td>
                      <td className="py-2 text-right font-medium text-neutral-900">{creditNote.reason}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mb-8 flex-1">
            <div className="rounded-2xl border border-neutral-200 overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-100/80 text-neutral-600" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                  <tr>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider w-16 text-center">#</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider">Item</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-center">Qty Returned</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-right">Amount Credited</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 bg-white">
                  {items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-6 py-4 text-center text-neutral-500 font-medium">{idx + 1}</td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-neutral-900">{item.medicines?.name}</p>
                        {item.medicines?.hsn_code && <p className="text-xs text-neutral-400 mt-1">HSN: {item.medicines.hsn_code}</p>}
                      </td>
                      <td className="px-6 py-4 text-center font-semibold text-neutral-700">{item.quantity}</td>
                      <td className="px-6 py-4 text-right font-bold text-neutral-900">{formatCurrency(item.refund_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8 flex justify-end">
              <div className="w-80 rounded-2xl bg-neutral-900 text-white p-6 shadow-md print:bg-black" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                <div className="flex justify-between items-end">
                  <span className="text-sm font-medium text-neutral-300">Total Credited</span>
                  <span className="text-3xl font-bold tracking-tight">{formatCurrency(creditNote.total_refund)}</span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-neutral-400 max-w-sm">
            This credit note reduces the amount owed by (or increases the credit balance of) the customer above. It does
            not modify the original invoice{" "}
            {sale ? (
              <Link href={`/dashboard/sales/${sale.id}/invoice`} target="_blank" className="hover:underline">
                #{sale.sale_number}
              </Link>
            ) : (
              "#—"
            )}
            , issued {sale?.sale_date ? formatDate(sale.sale_date) : ""}.
          </p>
        </div>

        <div className="bg-neutral-50 px-12 py-6 flex justify-between items-center text-xs text-neutral-400 print:bg-white print:border-t print:border-neutral-100">
          <p className="font-semibold text-neutral-600">Credit Note</p>
          <p className="flex items-center gap-1 font-medium">
            Generated securely by <span className="text-neutral-900 font-bold">RxSync</span>
          </p>
        </div>
      </div>
    </div>
    </>
  );
}
