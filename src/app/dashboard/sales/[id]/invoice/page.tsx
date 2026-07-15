import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Printer } from "lucide-react";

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
    <div className="min-h-screen bg-neutral-100 py-8 print:py-0 print:bg-white">
      <div className="mx-auto max-w-3xl bg-white shadow-sm print:shadow-none p-8 md:p-12 relative">
        {/* Print Action */}
        <div className="absolute top-4 right-4 print:hidden">
          <button 
            onClick="window.print()" 
            type="button" 
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
          >
            <Printer className="h-4 w-4" /> Print Invoice
          </button>
        </div>
        <script dangerouslySetInnerHTML={{ __html: `
          document.querySelector('button[type="button"]').addEventListener('click', () => window.print());
        `}} />

        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start border-b border-neutral-200 pb-6 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-neutral-900 tracking-tight">{invoiceTitle}</h1>
            <p className="text-sm text-neutral-500 mt-1">#{sale.sale_number}</p>
          </div>
          <div className="text-right mt-4 md:mt-0">
            <h2 className="font-semibold text-lg">{store?.name || "RxSync Pharmacy"}</h2>
            {store?.address && <p className="text-sm text-neutral-600 whitespace-pre-wrap">{store.address}</p>}
            {store?.phone && <p className="text-sm text-neutral-600">Ph: {store.phone}</p>}
            {store?.gstin && <p className="text-sm text-neutral-600 mt-1">GSTIN: {store.gstin}</p>}
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-2 gap-8 mb-8">
          <div>
            <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">Billed To</h3>
            {customer ? (
              <>
                <p className="font-medium text-neutral-900">{customer.name}</p>
                {customer.phone && <p className="text-sm text-neutral-600">{customer.phone}</p>}
                {customer.address && <p className="text-sm text-neutral-600 whitespace-pre-wrap">{customer.address}</p>}
              </>
            ) : (
              <p className="font-medium text-neutral-900">Walk-in Customer</p>
            )}
          </div>
          <div className="text-right">
            <div className="mb-4">
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">Date</h3>
              <p className="font-medium text-neutral-900">{formatDate(sale.sale_date)}</p>
            </div>
            <div>
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">Payment Mode</h3>
              <p className="font-medium text-neutral-900 capitalize">{sale.payment_mode}</p>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="mb-8 overflow-hidden rounded-lg border border-neutral-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-4 py-3 font-medium">Item Description</th>
                <th className="px-4 py-3 font-medium text-right">Qty</th>
                <th className="px-4 py-3 font-medium text-right">Rate</th>
                <th className="px-4 py-3 font-medium text-right">GST %</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium text-neutral-900">
                    {item.medicines?.name}
                    {item.medicines?.hsn_code && <span className="block text-xs text-neutral-500 font-normal">HSN: {item.medicines.hsn_code}</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{item.quantity}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(item.unit_price)}</td>
                  <td className="px-4 py-3 text-right">{item.gst_percent}%</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex flex-col items-end gap-2 text-sm">
          <div className="flex w-64 justify-between text-neutral-600">
            <span>Subtotal</span>
            <span>{formatCurrency(sale.subtotal)}</span>
          </div>
          {sale.discount_amount > 0 && (
            <div className="flex w-64 justify-between text-neutral-600">
              <span>Discount</span>
              <span>-{formatCurrency(sale.discount_amount)}</span>
            </div>
          )}
          <div className="flex w-64 justify-between text-neutral-600">
            <span>CGST</span>
            <span>{formatCurrency(sale.cgst_amount)}</span>
          </div>
          <div className="flex w-64 justify-between text-neutral-600">
            <span>SGST</span>
            <span>{formatCurrency(sale.sgst_amount)}</span>
          </div>
          <div className="mt-2 flex w-64 justify-between border-t border-neutral-200 pt-2 text-base font-bold text-neutral-900">
            <span>Grand Total</span>
            <span>{formatCurrency(sale.total)}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-16 pt-8 border-t border-neutral-200 text-center text-xs text-neutral-500">
          {footerText && <p className="font-medium text-neutral-700">{footerText}</p>}
          {invoiceNotes && <p className="mt-1 whitespace-pre-wrap">{invoiceNotes}</p>}
        </div>
      </div>
    </div>
  );
}
