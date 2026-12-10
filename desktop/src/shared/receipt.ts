import type { SnapshotStore } from './types.ts';

export type ReceiptPaperSize = '80mm' | 'a4';

export interface PrintableReceiptData {
  invoiceNo: string;
  soldAt: string;
  paymentMode: string;
  customerName: string | null;
  subtotal: number;
  cgst: number;
  sgst: number;
  discountAmount: number;
  roundOffAmount: number;
  payable: number;
  items: Array<{
    name: string;
    hsn_code: string | null;
    batch_no: string;
    expiry_date: string;
    quantity: number;
    free_quantity: number;
    mrp: number;
    unit_price: number;
    discount_percent: number;
    gst_percent: number;
  }>;
}

function esc(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTimeIST(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function buildReceiptHtml(
  store: SnapshotStore,
  bill: PrintableReceiptData,
  paper: ReceiptPaperSize,
): string {
  const isThermal = paper === '80mm';
  const rowsHtml = bill.items
    .map((it) => {
      const lineAmt =
        it.quantity * it.unit_price * (1 - it.discount_percent / 100);
      const qtyText =
        it.free_quantity > 0
          ? `${it.quantity}+${it.free_quantity}F`
          : `${it.quantity}`;
      return `
        <tr>
          <td>
            <div class="item-name">${esc(it.name)}</div>
            <div class="item-sub">
              ${it.hsn_code ? `HSN ${esc(it.hsn_code)} · ` : ''}Batch ${esc(it.batch_no)} · Exp ${esc(it.expiry_date)} · MRP ₹${it.mrp.toFixed(2)}
            </div>
          </td>
          <td class="num">${esc(qtyText)}</td>
          <td class="num">₹${it.unit_price.toFixed(2)}</td>
          <td class="num">${it.gst_percent}%</td>
          <td class="num">₹${lineAmt.toFixed(2)}</td>
        </tr>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'" />
  <title>${esc(bill.invoiceNo)}</title>
  <style>
    @page { margin: ${isThermal ? '2mm' : '10mm'}; }
    body {
      margin: 0;
      padding: ${isThermal ? '4px' : '12px'};
      font-family: 'Segoe UI', system-ui, sans-serif;
      color: #000;
      width: ${isThermal ? '72mm' : '190mm'};
      font-size: ${isThermal ? '11px' : '12px'};
    }
    .center { text-align: center; }
    .store-name { font-size: ${isThermal ? '14px' : '18px'}; font-weight: 700; }
    .muted { color: #333; font-size: ${isThermal ? '10px' : '11px'}; }
    .divider { border-top: 1px dashed #444; margin: 6px 0; }
    .meta { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: ${isThermal ? '10px' : '12px'}; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { padding: ${isThermal ? '3px 2px' : '5px 4px'}; border-bottom: 1px solid #ddd; vertical-align: top; text-align: left; }
    th { font-size: ${isThermal ? '10px' : '11px'}; border-top: 1px solid #000; border-bottom: 1px solid #000; }
    .num { text-align: right; white-space: nowrap; }
    .item-name { font-weight: 600; }
    .item-sub { font-size: ${isThermal ? '9px' : '10px'}; color: #444; }
    .totals { margin-top: 8px; display: grid; gap: 3px; }
    .totals-row { display: flex; justify-content: space-between; }
    .grand { font-size: ${isThermal ? '13px' : '15px'}; font-weight: 700; border-top: 1px solid #000; padding-top: 4px; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="center">
    <div class="store-name">${esc(store.invoiceTitle || store.name)}</div>
    ${store.address ? `<div class="muted">${esc(store.address)}</div>` : ''}
    ${store.phone ? `<div class="muted">Ph: ${esc(store.phone)}</div>` : ''}
    ${store.gstin ? `<div class="muted">GSTIN: ${esc(store.gstin)}</div>` : ''}
    ${store.drugLicenseNo ? `<div class="muted">DL: ${esc(store.drugLicenseNo)}</div>` : ''}
  </div>

  <div class="divider"></div>
  <div class="meta">
    <div><strong>Bill:</strong> ${esc(bill.invoiceNo)}</div>
    <div>${esc(formatDateTimeIST(bill.soldAt))}</div>
  </div>
  <div class="meta">
    <div><strong>Mode:</strong> ${esc(bill.paymentMode.toUpperCase())}</div>
    ${bill.customerName ? `<div><strong>Customer:</strong> ${esc(bill.customerName)}</div>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="num">Qty</th>
        <th class="num">Rate</th>
        <th class="num">GST</th>
        <th class="num">Amt</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="totals">
    <div class="totals-row"><span>Taxable</span><span>₹${bill.subtotal.toFixed(2)}</span></div>
    <div class="totals-row"><span>CGST + SGST</span><span>₹${(bill.cgst + bill.sgst).toFixed(2)}</span></div>
    ${bill.discountAmount > 0 ? `<div class="totals-row"><span>Discount</span><span>-₹${bill.discountAmount.toFixed(2)}</span></div>` : ''}
    ${bill.roundOffAmount !== 0 ? `<div class="totals-row"><span>Round off</span><span>₹${bill.roundOffAmount.toFixed(2)}</span></div>` : ''}
    <div class="totals-row grand"><span>TOTAL</span><span>₹${bill.payable.toFixed(2)}</span></div>
  </div>

  ${store.invoiceFooterText ? `<div class="divider"></div><div class="center muted">${esc(store.invoiceFooterText)}</div>` : ''}
  ${store.invoiceNotes ? `<div class="center muted" style="margin-top:4px;">${esc(store.invoiceNotes)}</div>` : ''}
</body>
</html>`;
}
