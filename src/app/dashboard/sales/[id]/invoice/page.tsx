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
    <div className="min-h-screen bg-neutral-100 py-8 print:py-0 print:bg-white flex justify-center">
      {/* Wrapper to control width and simulate A4 */}
      <div className="w-full max-w-[21cm] bg-white shadow-lg ring-1 ring-neutral-200 print:shadow-none print:ring-0 relative flex flex-col">
        
        {/* Print Action */}
        <div className="absolute top-4 right-4 print:hidden z-10">
          <PrintButton />
        </div>

        {/* Dark Header Banner */}
        <div className="bg-[#1c2a4c] text-white px-10 py-12 flex flex-col md:flex-row justify-between items-start print:bg-[#1c2a4c]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
          {/* Left Side: Store Info */}
          <div className="space-y-2 max-w-sm">
            <h1 className="text-3xl font-extrabold tracking-tight flex items-center gap-2">
              <svg className="w-8 h-8 text-orange-500" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L2 22h20L12 2zm0 3.8l7.2 14.2H4.8L12 5.8z" />
              </svg>
              {store?.name || "RxSync Pharmacy"}
            </h1>
            <div className="text-slate-300 text-xs space-y-0.5 mt-4 leading-tight">
              {store?.address && <p>{store.address}</p>}
              {store?.gstin && <p>Tax ID: {store.gstin}</p>}
              {store?.phone && <p>Tel: {store.phone}</p>}
            </div>
          </div>
          {/* Right Side: Invoice Meta */}
          <div className="text-right mt-8 md:mt-0">
            <h2 className="text-5xl font-black uppercase tracking-wider mb-2">{invoiceTitle}</h2>
            <p className="text-slate-300 text-sm mb-4">Ref No. {sale.sale_number}</p>
            <table className="text-sm text-slate-300 ml-auto">
              <tbody>
                <tr>
                  <td className="pr-4 py-0.5 font-medium text-slate-400">Invoice Date</td>
                  <td className="text-white">{formatDate(sale.sale_date)}</td>
                </tr>
                <tr>
                  <td className="pr-4 py-0.5 font-medium text-slate-400">Payment Mode</td>
                  <td className="text-white capitalize">{sale.payment_mode}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-10 flex-1 flex flex-col">
          {/* Billed To */}
          <div className="mb-10 w-1/2 pr-8">
            <h3 className="text-sm font-bold text-neutral-800 mb-2 border-b-2 border-neutral-200 pb-1">Billed To:</h3>
            {customer ? (
              <div className="text-sm text-neutral-600 leading-relaxed mt-2">
                <p className="font-bold text-neutral-900">{customer.name}</p>
                {customer.address && <p className="whitespace-pre-wrap">{customer.address}</p>}
                {customer.phone && <p>Tel: {customer.phone}</p>}
              </div>
            ) : (
              <div className="text-sm text-neutral-600 mt-2">
                <p className="font-bold text-neutral-900">Walk-in Customer</p>
              </div>
            )}
          </div>

          {/* Items Table */}
          <div className="mb-8 flex-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#1c2a4c] text-white print:bg-[#1c2a4c]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <th className="px-4 py-2 font-semibold text-left">No.</th>
                  <th className="px-4 py-2 font-semibold text-left">Description</th>
                  <th className="px-4 py-2 font-semibold text-center">Quantity</th>
                  <th className="px-4 py-2 font-semibold text-right">Unit Price</th>
                  <th className="px-4 py-2 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {items.map((item, idx) => (
                  <tr key={item.id} className={idx % 2 === 0 ? "bg-neutral-50 print:bg-neutral-50" : "bg-white"} style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    <td className="px-4 py-3 text-neutral-500">{idx + 1}</td>
                    <td className="px-4 py-3 text-neutral-900">
                      {item.medicines?.name}
                      {item.medicines?.hsn_code && <span className="text-xs text-neutral-400 ml-2">HSN: {item.medicines.hsn_code}</span>}
                    </td>
                    <td className="px-4 py-3 text-center text-neutral-600">{item.quantity}</td>
                    <td className="px-4 py-3 text-right text-neutral-600">{formatCurrency(item.unit_price)}</td>
                    <td className="px-4 py-3 text-right text-neutral-900">{formatCurrency(item.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Section */}
            <div className="mt-4 flex justify-end">
              <div className="w-64 text-sm">
                <div className="flex justify-between py-1.5 text-neutral-600">
                  <span>Subtotal</span>
                  <span>{formatCurrency(sale.subtotal)}</span>
                </div>
                {sale.discount_amount > 0 && (
                  <div className="flex justify-between py-1.5 text-neutral-600">
                    <span>Discount</span>
                    <span>-{formatCurrency(sale.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between py-1.5 text-neutral-600">
                  <span>CGST</span>
                  <span>{formatCurrency(sale.cgst_amount)}</span>
                </div>
                <div className="flex justify-between py-1.5 text-neutral-600">
                  <span>SGST</span>
                  <span>{formatCurrency(sale.sgst_amount)}</span>
                </div>
                
                <div className="mt-2 flex justify-between items-center bg-[#e2e2fa] print:bg-[#e2e2fa] p-3 font-bold text-[#1c2a4c]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <span>Amount Due</span>
                  <span className="text-lg">{formatCurrency(sale.total)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer content */}
          <div className="mt-8 flex justify-between items-end">
            <div className="w-1/2 pr-4 space-y-4">
              {store?.bank_details && (
                <div>
                  <h4 className="text-sm font-bold text-neutral-900 mb-1">Payment Info</h4>
                  <p className="text-xs text-neutral-500 leading-tight whitespace-pre-wrap">
                    {store.bank_details}
                  </p>
                </div>
              )}
              <div>
                <h4 className="text-sm font-bold text-neutral-900 mb-1">Notes</h4>
                <p className="text-xs text-neutral-500 leading-tight">
                  {invoiceNotes}
                </p>
              </div>
            </div>
            <div className="w-1/3 text-center flex flex-col items-center">
              {store?.signature_url && (
                <div className="h-16 mb-2 flex items-end justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={store.signature_url} alt="Authorized Signature" className="max-h-full max-w-full object-contain mix-blend-multiply" />
                </div>
              )}
              <div className="border-t border-neutral-300 w-full pt-2 mt-auto">
                <p className="text-xs text-neutral-500">Authorized Signature</p>
              </div>
            </div>
          </div>
        </div>
        
        {/* Very bottom footer */}
        <div className="px-10 py-4 border-t border-neutral-200 flex justify-between items-center text-[10px] text-neutral-500 bg-white">
          <p className="font-bold text-neutral-700">{footerText}</p>
          <p>Generated by RxSync POS</p>
        </div>

      </div>
    </div>
  );
}
