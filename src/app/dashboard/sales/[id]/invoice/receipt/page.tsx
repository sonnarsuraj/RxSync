import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { isOldPricingEra } from "@/lib/gst-calculations";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatVoucherTime } from "@/lib/receipt-utils";
import { ReceiptPrintButton } from "./print-button";
import { ROLL_COOKIE, parseRoll } from "./roll";
import { PaymentQr, type StorePaymentQr } from "@/components/payment-qr";
import { billDueSummary, todayInIndia } from "@/lib/bill-due";
import { paymentModeLabel } from "@/lib/payment-split";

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

// Compact thermal-roll receipt (80mm or 58mm roll, ?roll=) — a separate route from the A4 tax
// invoice (page.tsx one level up) rather than a print-mode toggle on it,
// because @page size/margin can't be conditionally scoped by a class or
// media query in standard CSS; a dedicated route gets its own unconditional
// @page rule, the same pattern already used for the A4 invoice and the
// A4/A5 payment-receipt voucher elsewhere in this app. Most Indian pharmacy
// counters print to a 2"-3" roll printer, not A4 — see brain.md 2026-09-21.
export default async function ThermalReceiptPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ roll?: string }> }) {
  const params = await props.params;
  // Roll width: ?roll=58|80 wins, otherwise this browser's last choice, else 80mm.
  const { roll: rollParam } = await props.searchParams;
  const roll = parseRoll(rollParam ?? (await cookies()).get(ROLL_COOKIE)?.value);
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
  const dueSummary = await billDueSummary(supabase, sale);
  const amountDue = dueSummary.due;
  // Live balance (as on today): "other bills", never "previous balance" (a reprint would include later bills).
  const otherBillsDue = sale.status === "cancelled" ? 0 : dueSummary.otherBillsDue;
  const asOnToday = todayInIndia();

  // Returns: the receipt the customer takes home shows them, same as the A4
  // invoice (the bill's own figures stay as issued; returns are added on top).
  const { data: saleReturns } = await supabase
    .from("sale_returns")
    .select("return_number, total_refund, sale_return_items (sale_item_id, quantity, refund_amount)")
    .eq("sale_id", saleId)
    .order("return_date", { ascending: true })
    .returns<{ return_number: string; total_refund: number; sale_return_items: { sale_item_id: number; quantity: number; refund_amount: number }[] }[]>();
  const returnedByItem = new Map<number, number>();
  const refundByItem = new Map<number, number>();
  for (const r of saleReturns ?? []) {
    for (const ri of r.sale_return_items) {
      returnedByItem.set(ri.sale_item_id, (returnedByItem.get(ri.sale_item_id) ?? 0) + ri.quantity);
      refundByItem.set(ri.sale_item_id, (refundByItem.get(ri.sale_item_id) ?? 0) + Number(ri.refund_amount));
    }
  }
  const totalRefunded = (saleReturns ?? []).reduce((sum, r) => sum + Number(r.total_refund), 0);
  const netAfterReturns = Math.round((Number(sale.total) - totalRefunded) * 100) / 100;

  // Sales before 2026-07-16 stored unit_price EXCLUSIVE of GST — see brain.md
  // "Standing conventions". Mirrors the same branch used on the A4 invoice.
  const isOldEra = isOldPricingEra(sale.sale_date);
  const lineNetInclusive = (item: SaleItem) => {
    const gross = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
    return isOldEra ? gross * (1 + item.gst_percent / 100) : gross;
  };

  // Same store-owner choice as the A4 invoice (sales.returns_display):
  // 'clean' prints what the customer kept with the totals scaled to the net
  // amount; 'marked' prints the original lines with the returns marked.
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const hasReturns = totalRefunded > 0;
  const cleanReturns = hasReturns && (sale as { returns_display?: string | null }).returns_display !== "marked";
  const showReturnMarks = hasReturns && !cleanReturns;
  const preDiscountTotal = items.reduce((sum, item) => sum + lineNetInclusive(item), 0);
  const discountRatio = preDiscountTotal > 0 ? Math.min(1, Math.max(0, Number(sale.discount_amount) / preDiscountTotal)) : 0;
  const remainingFactor = (item: SaleItem) => {
    if (!cleanReturns) return 1;
    if ((returnedByItem.get(item.id) ?? 0) >= item.quantity + item.free_quantity) return 0;
    const full = lineNetInclusive(item) * (1 - discountRatio);
    return full > 0 ? Math.min(1, Math.max(0, 1 - (refundByItem.get(item.id) ?? 0) / full)) : 1;
  };
  const shownItems = cleanReturns
    ? items.filter((item) => (returnedByItem.get(item.id) ?? 0) < item.quantity + item.free_quantity)
    : items;
  const shownQty = (item: SaleItem) =>
    cleanReturns ? Math.max(0, item.quantity - (returnedByItem.get(item.id) ?? 0)) : item.quantity;
  const shownFree = (item: SaleItem) => {
    if (!cleanReturns) return item.free_quantity;
    const returned = returnedByItem.get(item.id) ?? 0;
    return returned <= item.quantity ? item.free_quantity : Math.max(0, item.quantity + item.free_quantity - returned);
  };
  // Clean mode: tax rebuilt per GST rate from what each line still holds —
  // exactly the A4 invoice's method, so the two copies always agree. (Scaling
  // the bill's tax by net/total is wrong when the returned items carry a
  // different GST rate than the kept ones.)
  const lineTaxable = (item: SaleItem) => {
    const gross = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
    return isOldEra ? gross : gross / (1 + item.gst_percent / 100);
  };
  const taxByRate = new Map<number, number>();
  for (const item of items) {
    const factor = remainingFactor(item);
    if (factor === 0) continue;
    const rate = item.gst_percent || 0;
    const tax = (lineNetInclusive(item) - lineTaxable(item)) * (1 - discountRatio) * factor;
    taxByRate.set(rate, (taxByRate.get(rate) ?? 0) + tax);
  }
  const isInterstate = Number(sale.igst_amount ?? 0) > 0;
  let rebuiltCgst = 0;
  let rebuiltSgst = 0;
  let rebuiltIgst = 0;
  for (const raw of taxByRate.values()) {
    const tax = round2(raw);
    const half = round2(tax / 2);
    if (isInterstate) rebuiltIgst += tax;
    else {
      rebuiltCgst += half;
      rebuiltSgst += round2(tax - half);
    }
  }
  const shownIgst = cleanReturns ? round2(rebuiltIgst) : Number(sale.igst_amount ?? 0);
  const shownCgst = cleanReturns ? round2(rebuiltCgst) : Number(sale.cgst_amount);
  const shownSgst = cleanReturns ? round2(rebuiltSgst) : Number(sale.sgst_amount);
  const shownTotal = cleanReturns ? netAfterReturns : Number(sale.total);
  const shownSubtotal = cleanReturns ? round2(shownTotal - shownIgst - shownCgst - shownSgst) : Number(sale.subtotal);
  // Returns refund their share of the bill discount, so what's left of it scales with the bill.
  const shownDiscount =
    cleanReturns && Number(sale.total) > 0
      ? round2((Number(sale.discount_amount) * netAfterReturns) / Number(sale.total))
      : Number(sale.discount_amount);

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          /* No @page size: "80mm auto" is not valid CSS (browsers drop it), and a fixed height would feed blank paper.
             The roll printer's own paper decides the page; the content is capped at the roll's printable width below,
             so it also stays receipt-sized if printed on an A4 printer by mistake. */
          @page { margin: ${roll === 58 ? "2mm 3mm" : "2mm 4mm"}; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `,
        }}
      />
      <div className="min-h-dvh bg-muted/40 p-4 print:bg-white print:p-0 flex flex-col items-center">
        <div className="mb-4 flex w-full max-w-[340px] items-center justify-between print:hidden">
          <ReceiptPrintButton saleId={sale.id} roll={roll} />
        </div>

        <div
          id="thermal-receipt-sheet"
          className={`${roll === 58 ? "w-[190px] text-[10px] print:max-w-[48mm]" : "w-[300px] text-[11px] print:max-w-[72mm]"} print:w-full bg-card print:bg-white border border-border print:border-none rounded-lg print:rounded-none shadow-sm print:shadow-none p-3 print:p-0 font-mono leading-snug text-foreground print:text-black`}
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
            {cleanReturns && shownItems.length === 0 ? (
              <p className="mb-1.5 text-center text-[10px] font-bold">ALL ITEMS ON THIS BILL WERE RETURNED</p>
            ) : null}
            {shownItems.map((item, idx) => {
              const amount = round2(lineNetInclusive(item) * remainingFactor(item));
              return (
                <div key={item.id} className="mb-1.5">
                  <div className="flex justify-between gap-1">
                    {/* 58mm: wrap long names instead of cutting them off (only ~26 characters fit a line). */}
                    <span className={roll === 58 ? "min-w-0 break-words" : "truncate"}>
                      {idx + 1}. {item.medicines?.name}
                    </span>
                    <span className="shrink-0">{formatCurrency(amount)}</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-muted-foreground print:text-neutral-600 pl-3">
                    <span>
                      {shownQty(item)} x {item.unit_price.toFixed(2)}
                      {shownFree(item) > 0 ? ` (+${shownFree(item)} free)` : ""}
                      {item.discount_percent > 0 ? ` -${item.discount_percent}%` : ""}
                    </span>
                    {item.medicine_batches?.batch_no ? <span>B:{item.medicine_batches.batch_no}</span> : null}
                  </div>
                  {showReturnMarks && returnedByItem.get(item.id) ? (
                    <div className="pl-3 text-[10px] font-bold">
                      RETURNED {returnedByItem.get(item.id)}
                      {(returnedByItem.get(item.id) ?? 0) >= item.quantity + item.free_quantity ? " (ALL)" : ""}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="border-t border-dashed border-current pt-1.5 mt-1 space-y-0.5">
            {/* Taxable value + tax = total; the discount is already inside it. */}
            <div className="flex justify-between">
              <span>Taxable value</span>
              <span>{formatCurrency(shownSubtotal)}</span>
            </div>
            {Number(sale.igst_amount ?? 0) > 0 ? (
              <div className="flex justify-between">
                <span>IGST</span>
                <span>{formatCurrency(shownIgst)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span>{formatCurrency(shownCgst)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span>{formatCurrency(shownSgst)}</span>
                </div>
              </>
            )}
            {shownDiscount > 0 ? (
              <div className="flex justify-between text-[10px]">
                <span>(includes discount)</span>
                <span>{formatCurrency(shownDiscount)}</span>
              </div>
            ) : null}
            {!cleanReturns && Number(sale.round_off ?? 0) !== 0 ? (
              <div className="flex justify-between">
                <span>Round off</span>
                <span>
                  {Number(sale.round_off) > 0 ? "+" : "-"}
                  {formatCurrency(Math.abs(Number(sale.round_off)))}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between font-bold text-sm border-t border-current pt-1 mt-1">
              <span>TOTAL</span>
              <span>{formatCurrency(shownTotal)}</span>
            </div>
            {showReturnMarks ? (
              <>
                <div className="flex justify-between text-[10px]">
                  <span>Less returns ({(saleReturns ?? []).map((r) => r.return_number).join(", ")})</span>
                  <span>-{formatCurrency(totalRefunded)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm border-t border-current pt-1">
                  <span>NET</span>
                  <span>{formatCurrency(netAfterReturns)}</span>
                </div>
              </>
            ) : null}
            <div className="flex justify-between text-[10px] pt-0.5">
              <span>Paid ({paymentModeLabel(sale).toUpperCase()})</span>
              {/* With money due, Paid = net bill − due, so Paid + Balance due always adds up (udhaar paid later
                  is recorded against the customer, not the bill; billDueSummary accounts for it). */}
              <span>
                {formatCurrency(
                  sale.status !== "cancelled" && amountDue > 0
                    ? Math.max(0, (hasReturns ? netAfterReturns : Number(sale.total)) - amountDue)
                    : cleanReturns ? Math.min(Number(sale.amount_paid), shownTotal) : sale.amount_paid,
                )}
              </span>
            </div>
            {sale.status !== "cancelled" && amountDue > 0 ? (
              <div className="flex justify-between text-[11px] font-bold">
                <span>BALANCE DUE</span>
                <span>{formatCurrency(amountDue)}</span>
              </div>
            ) : null}
            {otherBillsDue > 0 ? (
              <>
                {amountDue > 0 ? (
                  <div className="flex justify-between text-[10px]">
                    <span>Other dues</span>
                    <span>{formatCurrency(otherBillsDue)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-[10px] font-bold">
                  <span>TOTAL OUTSTANDING ({asOnToday})</span>
                  <span>{formatCurrency(amountDue + otherBillsDue)}</span>
                </div>
              </>
            ) : null}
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

          <PaymentQr store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={shownTotal} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={sale.status === "cancelled"} variant="thermal" />

          <div className="text-center border-t border-dashed border-current pt-1.5 mt-1.5 text-[10px]">
            <p>{store?.invoice_footer_text || "Thank you for your business!"}</p>
            <p className="mt-1">Generated by RxSync</p>
          </div>
        </div>
      </div>
    </>
  );
}
