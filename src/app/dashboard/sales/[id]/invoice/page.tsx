import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PrintButton } from "./print-button";

export default async function InvoicePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const saleId = parseInt(params.id, 10);
  if (isNaN(saleId)) return notFound();

  const supabase = await createClient();

  const { data: sale, error } = await supabase
    .from("sales")
    .select(`
      *,
      customers (name, phone, address),
      stores (name, address, phone, gstin, invoice_title, invoice_footer_text, invoice_notes),
      sale_items (
        id,
        quantity,
        unit_price,
        line_total,
        gst_percent,
        medicines (name, hsn_code)
      )
    `)
    .eq("id", saleId)
    .single();

  if (error || !sale) return notFound();

  const customer = sale.customers as any;
  const store = sale.stores as any;
  const items = (sale.sale_items as any[]) || [];

  const invoiceTitle = store?.invoice_title || "INVOICE";
  const footerText = store?.invoice_footer_text || "Thank you for your business!";
  const invoiceNotes = store?.invoice_notes || "This is a computer generated invoice and does not require a signature.";

  return (
    <div className="min-h-screen bg-muted/30 py-8 print:py-0 print:bg-white">
      <div className="mx-auto max-w-[21cm] bg-white shadow-lg ring-1 ring-neutral-200 print:shadow-none print:ring-0 p-10 md:p-14 relative overflow-hidden rounded-xl print:rounded-none">
        
        {/* Decorative Top Accent */}
        <div className="absolute top-0 left-0 w-full h-2 bg-primary print:bg-black" />

        {/* Print Action */}
        <div className="absolute top-6 right-6 print:hidden">
          <PrintButton />
        </div>

        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start pb-8 mb-8 border-b border-neutral-100">
          <div className="flex flex-col gap-1">
            <h1 className="text-4xl font-extrabold tracking-tight text-primary print:text-black uppercase">{invoiceTitle}</h1>
            <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mt-1">
              Invoice No: <span className="text-foreground font-semibold">#{sale.sale_number}</span>
            </p>
          </div>
          <div className="text-left md:text-right mt-6 md:mt-0">
            <h2 className="text-2xl font-bold text-neutral-900 tracking-tight">{store?.name || "RxSync Pharmacy"}</h2>
            <div className="mt-2 space-y-1 text-sm text-neutral-500">
              {store?.address && <p className="whitespace-pre-wrap leading-relaxed">{store.address}</p>}
              {store?.phone && <p>Ph: <span className="font-medium text-neutral-700">{store.phone}</span></p>}
              {store?.gstin && <p>GSTIN: <span className="font-medium text-neutral-700">{store.gstin}</span></p>}
            </div>
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-2 gap-12 mb-10">
          <div className="bg-neutral-50 p-5 rounded-lg border border-neutral-100">
            <h3 className="text-[11px] font-bold text-primary print:text-black uppercase tracking-widest mb-3">Billed To</h3>
            {customer ? (
              <div className="space-y-1.5">
                <p className="font-bold text-neutral-900 text-lg">{customer.name}</p>
                {customer.phone && <p className="text-sm text-neutral-600 font-medium">{customer.phone}</p>}
                {customer.address && <p className="text-sm text-neutral-500 whitespace-pre-wrap leading-relaxed">{customer.address}</p>}
              </div>
            ) : (
              <p className="font-bold text-neutral-900 text-lg italic">Walk-in Customer</p>
            )}
          </div>
          <div className="flex flex-col justify-center items-end text-right space-y-4">
            <div>
              <h3 className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest mb-1">Date of Issue</h3>
              <p className="font-semibold text-neutral-900 text-base">{formatDate(sale.sale_date)}</p>
            </div>
            <div>
              <h3 className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest mb-1">Payment Method</h3>
              <div className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-semibold text-primary print:border print:border-black print:text-black">
                {sale.payment_mode.toUpperCase()}
              </div>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="mb-8 overflow-hidden rounded-xl border border-neutral-200 shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-100/80 text-neutral-600 border-b border-neutral-200">
              <tr>
                <th className="px-5 py-4 font-semibold tracking-wide text-xs uppercase">Description</th>
                <th className="px-5 py-4 font-semibold tracking-wide text-xs uppercase text-center">Qty</th>
                <th className="px-5 py-4 font-semibold tracking-wide text-xs uppercase text-right">Rate</th>
                <th className="px-5 py-4 font-semibold tracking-wide text-xs uppercase text-right">GST %</th>
                <th className="px-5 py-4 font-semibold tracking-wide text-xs uppercase text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-neutral-50/50 transition-colors">
                  <td className="px-5 py-4">
                    <p className="font-medium text-neutral-900">{item.medicines?.name}</p>
                    {item.medicines?.hsn_code && <p className="text-[11px] text-neutral-400 font-medium mt-0.5">HSN: {item.medicines.hsn_code}</p>}
                  </td>
                  <td className="px-5 py-4 text-center font-medium text-neutral-700">{item.quantity}</td>
                  <td className="px-5 py-4 text-right text-neutral-600">{formatCurrency(item.unit_price)}</td>
                  <td className="px-5 py-4 text-right text-neutral-500">{item.gst_percent}%</td>
                  <td className="px-5 py-4 text-right font-medium text-neutral-900">{formatCurrency(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end mb-12">
          <div className="w-full max-w-sm rounded-xl bg-neutral-50 p-6 border border-neutral-100">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-neutral-600 font-medium">
                <span>Subtotal</span>
                <span className="text-neutral-900">{formatCurrency(sale.subtotal)}</span>
              </div>
              {sale.discount_amount > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Discount</span>
                  <span>-{formatCurrency(sale.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-500">
                <span>CGST</span>
                <span>{formatCurrency(sale.cgst_amount)}</span>
              </div>
              <div className="flex justify-between text-neutral-500">
                <span>SGST</span>
                <span>{formatCurrency(sale.sgst_amount)}</span>
              </div>
              <div className="mt-4 pt-4 flex justify-between border-t border-neutral-200/80">
                <span className="text-base font-bold text-neutral-900 uppercase tracking-wide">Grand Total</span>
                <span className="text-xl font-black text-primary print:text-black">{formatCurrency(sale.total)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-8 border-t-2 border-dashed border-neutral-200 text-center">
          {footerText && <h4 className="text-lg font-bold text-neutral-900 tracking-tight mb-2">{footerText}</h4>}
          {invoiceNotes && <p className="text-sm text-neutral-500 whitespace-pre-wrap max-w-xl mx-auto leading-relaxed">{invoiceNotes}</p>}
          <div className="mt-8 text-[10px] text-neutral-400 font-medium uppercase tracking-widest">
            Generated by RxSync
          </div>
        </div>
      </div>
    </div>
  );
}
