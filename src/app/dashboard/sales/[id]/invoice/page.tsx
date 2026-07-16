import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PrintButton } from "./print-button";

type Customer = {
  name: string;
  phone: string | null;
  address: string | null;
};

type Store = {
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  invoice_title: string | null;
  invoice_footer_text: string | null;
  invoice_notes: string | null;
  signature_url: string | null;
  bank_details: string | null;
};

type SaleItem = {
  id: number;
  quantity: number;
  free_quantity: number;
  mrp: number;
  discount_percent: number;
  unit_price: number;
  line_total: number;
  gst_percent: number;
  medicines: {
    name: string;
    hsn_code: string | null;
  } | null;
};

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
      stores (name, address, phone, gstin, invoice_title, invoice_footer_text, invoice_notes, signature_url, bank_details),
      sale_items (
        id,
        quantity,
        free_quantity,
        mrp,
        discount_percent,
        unit_price,
        line_total,
        gst_percent,
        medicines (name, hsn_code)
      )
    `)
    .eq("id", saleId)
    .single();

  if (error || !sale) return notFound();

  const customer = sale.customers as unknown as Customer | null;
  const store = sale.stores as unknown as Store | null;
  const items = (sale.sale_items as unknown as SaleItem[]) || [];

  const invoiceTitle = store?.invoice_title || "TAX INVOICE";
  const footerText = store?.invoice_footer_text || "Thank you for your business!";
  const invoiceNotes = store?.invoice_notes || "This is a computer generated invoice and does not require a signature.";

  return (
    <div className="min-h-screen bg-neutral-100 py-12 print:py-0 print:bg-white flex justify-center font-sans text-neutral-900">
      {/* Wrapper to control width and simulate A4 */}
      <div className="w-full max-w-[21cm] bg-white shadow-2xl ring-1 ring-neutral-200/60 print:shadow-none print:ring-0 relative flex flex-col overflow-hidden rounded-xl print:rounded-none">
        
        {/* Print Action */}
        <div className="absolute top-6 right-6 print:hidden z-10">
          <PrintButton />
        </div>

        {/* Decorative Top Accent */}
        <div className="h-2 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 print:from-[#1c2a4c] print:to-[#1c2a4c]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }} />

        <div className="p-12 flex-1 flex flex-col">
          {/* Header Section */}
          <header className="flex justify-between items-start mb-12">
            <div className="space-y-4 max-w-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 print:bg-neutral-100 print:text-neutral-900">
                  <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2L2 22h20L12 2zm0 3.8l7.2 14.2H4.8L12 5.8z" />
                  </svg>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
                  {store?.name || "RxSync Pharmacy"}
                </h1>
              </div>
              <div className="text-neutral-500 text-sm space-y-1 leading-relaxed">
                {store?.address && <p>{store.address}</p>}
                {store?.gstin && <p>GSTIN: <span className="font-medium text-neutral-700">{store.gstin}</span></p>}
                {store?.phone && <p>Tel: <span className="font-medium text-neutral-700">{store.phone}</span></p>}
              </div>
            </div>
            
            <div className="text-right">
              <h2 className="text-4xl font-black uppercase tracking-widest text-neutral-200 print:text-neutral-300 mb-2">{invoiceTitle}</h2>
              <p className="text-lg font-semibold text-neutral-800">#{sale.sale_number}</p>
            </div>
          </header>

          {/* Info Grid (Billed To & Details) */}
          <div className="grid grid-cols-2 gap-8 mb-12">
            <div className="bg-neutral-50 rounded-2xl p-6 border border-neutral-100 print:bg-neutral-50/50 print:border-neutral-200">
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-4">Billed To</h3>
              {customer ? (
                <div className="text-sm text-neutral-600 leading-relaxed space-y-1">
                  <p className="font-bold text-base text-neutral-900 mb-2">{customer.name}</p>
                  {customer.address && <p className="whitespace-pre-wrap">{customer.address}</p>}
                  {customer.phone && <p className="pt-2">Tel: <span className="font-medium text-neutral-800">{customer.phone}</span></p>}
                </div>
              ) : (
                <div className="text-sm text-neutral-600">
                  <p className="font-bold text-base text-neutral-900">Walk-in Customer</p>
                </div>
              )}
            </div>

            <div className="bg-neutral-50 rounded-2xl p-6 border border-neutral-100 print:bg-neutral-50/50 print:border-neutral-200">
              <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-4">Invoice Details</h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-neutral-200/60">
                  <tr>
                    <td className="py-2 text-neutral-500">Issue Date</td>
                    <td className="py-2 text-right font-medium text-neutral-900">{formatDate(sale.sale_date)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-500">Payment Mode</td>
                    <td className="py-2 text-right font-medium text-neutral-900 capitalize">{sale.payment_mode}</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-neutral-500">Total Items</td>
                    <td className="py-2 text-right font-medium text-neutral-900">{items.length}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Items Table */}
          <div className="mb-8 flex-1">
            <div className="rounded-2xl border border-neutral-200 overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-100/80 text-neutral-600 print:bg-neutral-100" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <tr>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider w-16 text-center">#</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider">Item Description</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-right">MRP</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-center">Qty</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-center">Free</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-center">Dis%</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-right">Rate</th>
                    <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 bg-white">
                  {items.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-neutral-50/50 transition-colors">
                      <td className="px-6 py-4 text-center text-neutral-500 font-medium">{idx + 1}</td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-neutral-900">{item.medicines?.name}</p>
                        {item.medicines?.hsn_code && <p className="text-xs text-neutral-400 mt-1">HSN: {item.medicines.hsn_code}</p>}
                      </td>
                      <td className="px-6 py-4 text-right text-neutral-600 font-medium">{formatCurrency(item.mrp)}</td>
                      <td className="px-6 py-4 text-center">
                        <span className="inline-flex items-center justify-center bg-neutral-100 text-neutral-700 font-semibold h-7 px-3 rounded-full text-xs">
                          {item.quantity}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center text-neutral-600 font-medium">{item.free_quantity}</td>
                      <td className="px-6 py-4 text-center text-neutral-600 font-medium">{item.discount_percent}%</td>
                      <td className="px-6 py-4 text-right text-neutral-600 font-medium">{formatCurrency(item.unit_price)}</td>
                      <td className="px-6 py-4 text-right font-bold text-neutral-900">{formatCurrency(item.quantity * item.unit_price * (1 - item.discount_percent / 100))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Section */}
            <div className="mt-8 flex justify-end">
              <div className="w-80">
                <div className="space-y-3 text-sm text-neutral-600 px-2 mb-4">
                  <div className="flex justify-between items-center">
                    <span>Taxable Value</span>
                    <span className="font-medium text-neutral-900">{formatCurrency(sale.subtotal)}</span>
                  </div>
                  {sale.discount_amount > 0 && (
                    <div className="flex justify-between items-center text-emerald-600">
                      <span>Discount</span>
                      <span className="font-medium">-{formatCurrency(sale.discount_amount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span>CGST</span>
                    <span className="font-medium text-neutral-900">{formatCurrency(sale.cgst_amount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>SGST</span>
                    <span className="font-medium text-neutral-900">{formatCurrency(sale.sgst_amount)}</span>
                  </div>
                </div>
                
                <div className="rounded-2xl bg-neutral-900 text-white p-6 shadow-md print:bg-black print:text-white" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <div className="flex justify-between items-end">
                    <span className="text-sm font-medium text-neutral-300">Total Amount</span>
                    <span className="text-3xl font-bold tracking-tight">{formatCurrency(sale.total)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer content */}
          <div className="mt-12 flex justify-between items-end pt-8 border-t border-neutral-100">
            <div className="w-1/2 pr-4 space-y-6">
              {store?.bank_details && (
                <div>
                  <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">Payment Information</h4>
                  <p className="text-sm font-medium text-neutral-800 leading-relaxed whitespace-pre-wrap">
                    {store.bank_details}
                  </p>
                </div>
              )}
              <div>
                <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">Terms & Notes</h4>
                <p className="text-xs text-neutral-500 leading-relaxed max-w-sm">
                  {invoiceNotes}
                </p>
              </div>
            </div>
            <div className="w-1/3 text-center flex flex-col items-center">
              {store?.signature_url && (
                <div className="h-20 mb-3 flex items-end justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={store.signature_url} alt="Authorized Signature" className="max-h-full max-w-full object-contain mix-blend-multiply opacity-90" />
                </div>
              )}
              <div className="border-t-2 border-neutral-200 w-full pt-3 mt-auto">
                <p className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Authorized Signature</p>
              </div>
            </div>
          </div>
        </div>
        
        {/* Very bottom footer */}
        <div className="bg-neutral-50 px-12 py-6 flex justify-between items-center text-xs text-neutral-400 print:bg-white print:border-t print:border-neutral-100">
          <p className="font-semibold text-neutral-600">{footerText}</p>
          <p className="flex items-center gap-1 font-medium">Generated securely by <span className="text-neutral-900 font-bold">RxSync</span></p>
        </div>

      </div>
    </div>
  );
}
