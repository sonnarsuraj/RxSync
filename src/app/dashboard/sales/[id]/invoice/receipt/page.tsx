import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatVoucherTime } from "@/lib/receipt-utils";
import { ReceiptPrintButton } from "./print-button";
import { PaymentQr, type StorePaymentQr } from "@/components/payment-qr";
import { billAmountDue } from "@/lib/bill-due";

type Customer = {
  name: string;
  phone: string | null;
};

type Store = {
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  drug_license_no: string | null;
  logo_image: string | null;
  invoice_footer_text: string | null;
} & StorePaymentQr;

type SaleItem = {
  id: number;
  quantity: number;
  free_quantity: number;
  discount_percent: number;
  unit_price: number;
  gst_percent: number;
  medicines: { name: string } | null;
  medicine_batches: { batch_no: string; expiry_date: string } | null;
};

// Compact 80mm thermal-roll receipt — a separate route from the A4 tax
// invoice (page.tsx one level up) rather than a print-mode toggle on it,
// because @page size/margin can't be conditionally scoped by a class or
// media query in standard CSS; a dedicated route gets its own unconditional
// @page rule, the same pattern already used for the A4 invoice and the
// A4/A5 payment-receipt voucher elsewhere in this app. Most Indian pharmacy
// counters print to a 2"-3" roll printer, not A4 — see brain.md 2026-09-21.
export default async function ThermalReceiptPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const saleId = parseInt(params.id, 10);
  if (isNaN(saleId)) return notFound();

  const supabase = await createClient();

  const { data: sale, error } = await supabase
    .from("sales")
    .select(`
      *,
      customers (name, phone),
      stores (name, address, phone, gstin, drug_license_no, logo_image, invoice_footer_text, upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image, upi_qr_mode),
      sale_items (
        id,
        quantity,
        free_quantity,
        discount_percent,
        unit_price,
        gst_percent,
        medicines (name),
        medicine_batches (batch_no, expiry_date)
      )
    `)
    .eq("id", saleId)
    .single();

  if (error || !sale) return notFound();

  const customer = sale.customers as unknown as Customer | null;
  const store = sale.stores as unknown as Store | null;
  const items = (sale.sale_items as unknown as SaleItem[]) || [];
  const amountDue = await billAmountDue(supabase, sale);

  // Sales before 2026-07-16 stored unit_price EXCLUSIVE of GST — see brain.md
  // "Standing conventions". Mirrors the same branch used on the A4 invoice.
  const PRICING_FORMULA_CUTOVER = new Date("2026-07-16T00:00:00Z");
  const isOldEra = new Date(sale.sale_date) < PRICING_FORMULA_CUTOVER;
  const lineNetInclusive = (item: SaleItem) => {
    const gross = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
    return isOldEra ? gross * (1 + item.gst_percent / 100) : gross;
  };

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          @page { size: 80mm auto; margin: 2mm 3mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `,
        }}
      />
      <div className="min-h-screen bg-muted/40 p-4 print:bg-white print:p-0 flex flex-col items-center">
        <div className="mb-4 flex w-full max-w-[340px] items-center justify-between print:hidden">
          <ReceiptPrintButton saleId={sale.id} />
        </div>

        <div
          id="thermal-receipt-sheet"
          className="w-[300px] print:w-full bg-card print:bg-white border border-border print:border-none rounded-lg print:rounded-none shadow-sm print:shadow-none p-3 font-mono text-[11px] leading-snug text-foreground print:text-black"
        >
          <div className="text-center border-b border-dashed border-current pb-2 mb-2">
            {store?.logo_image ? (
              // Thermal printers are black-and-white: print the logo in greyscale.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={store.logo_image} alt="" className="mx-auto mb-1 h-10 max-w-[140px] object-contain grayscale" />
            ) : null}
            <p className="font-bold text-sm uppercase">{store?.name || "RxSync Pharmacy"}</p>
            {store?.address ? <p className="text-[10px]">{store.address}</p> : null}
            {store?.phone ? <p className="text-[10px]">Ph: {store.phone}</p> : null}
            <p className="text-[10px]">GSTIN: {store?.gstin || "URP"}</p>
            {store?.drug_license_no ? <p className="text-[10px]">D.L.: {store.drug_license_no}</p> : null}
          </div>

          {sale.status === "cancelled" ? (
            <p className="mb-1 border border-black text-center text-xs font-bold tracking-widest">*** CANCELLED ***</p>
          ) : null}
          <div className="flex justify-between text-[10px] mb-1">
            <span>Bill: {sale.sale_number}</span>
            <span>{formatDate(sale.sale_date)}</span>
          </div>
          <div className="flex justify-between text-[10px] mb-2">
            <span>{formatVoucherTime(sale.sale_date)}</span>
            <span>{customer?.name || "Cash Sale"}</span>
          </div>

          <div className="border-t border-dashed border-current pt-1.5">
            {items.map((item, idx) => {
              const amount = lineNetInclusive(item);
              return (
                <div key={item.id} className="mb-1.5">
                  <div className="flex justify-between gap-1">
                    <span className="truncate">
                      {idx + 1}. {item.medicines?.name}
                    </span>
                    <span className="shrink-0">{formatCurrency(amount)}</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-muted-foreground print:text-neutral-600 pl-3">
                    <span>
                      {item.quantity} x {item.unit_price.toFixed(2)}
                      {item.free_quantity > 0 ? ` (+${item.free_quantity} free)` : ""}
                      {item.discount_percent > 0 ? ` -${item.discount_percent}%` : ""}
                    </span>
                    {item.medicine_batches?.batch_no ? <span>B:{item.medicine_batches.batch_no}</span> : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-dashed border-current pt-1.5 mt-1 space-y-0.5">
            {/* Taxable value + tax = total; the discount is already inside it. */}
            <div className="flex justify-between">
              <span>Taxable value</span>
              <span>{formatCurrency(sale.subtotal)}</span>
            </div>
            {Number(sale.igst_amount ?? 0) > 0 ? (
              <div className="flex justify-between">
                <span>IGST</span>
                <span>{formatCurrency(sale.igst_amount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span>{formatCurrency(sale.cgst_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span>{formatCurrency(sale.sgst_amount)}</span>
                </div>
              </>
            )}
            {sale.discount_amount > 0 ? (
              <div className="flex justify-between text-[10px]">
                <span>(includes discount)</span>
                <span>{formatCurrency(sale.discount_amount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-bold text-sm border-t border-current pt-1 mt-1">
              <span>TOTAL</span>
              <span>{formatCurrency(sale.total)}</span>
            </div>
            <div className="flex justify-between text-[10px] pt-0.5">
              <span>Paid ({sale.payment_mode.toUpperCase()})</span>
              <span>{formatCurrency(sale.amount_paid)}</span>
            </div>
            {sale.payment_reference ? (
              <div className="flex justify-between text-[10px]">
                <span>Ref</span>
                <span>{sale.payment_reference}</span>
              </div>
            ) : null}
          </div>

          {sale.prescription_note ? (
            <div className="border-t border-dashed border-current pt-1.5 mt-1.5 text-[10px]">
              Rx: {sale.prescription_note}
            </div>
          ) : null}

          <PaymentQr store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={Number(sale.total)} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={sale.status === "cancelled"} variant="thermal" />

          <div className="text-center border-t border-dashed border-current pt-1.5 mt-1.5 text-[10px]">
            <p>{store?.invoice_footer_text || "Thank you for your business!"}</p>
            <p className="mt-1">Generated by RxSync</p>
          </div>
        </div>
      </div>
    </>
  );
}
