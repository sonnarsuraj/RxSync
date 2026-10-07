import QRCode from "qrcode";
import { upiPayloadForBill } from "@/lib/upi";

// "Scan & pay" block for the A4 invoice and the 80mm thermal receipt.
// Server component: the QR is drawn as inline SVG, so it is razor-sharp on any
// printer, in the WhatsApp PDF, and needs no image hosting.
//
// What it shows (stores.upi_qr_mode):
//   'always' (default, "smart") on every bill, but the amount is filled in only
//            when the customer should pay now:
//              - money is still due on the bill -> that amount
//              - a UPI bill opened within 30 min of billing -> the bill amount
//                (the customer is paying at the counter right now)
//            otherwise: "Paid, thank you" with a plain QR (no amount), so a
//            reprint never invites a second payment.
//   'due'    only on bills with money due; nothing on paid bills.

export type StorePaymentQr = {
  upi_vpa: string | null;
  upi_payee_name: string | null;
  upi_qr_payload: string | null;
  upi_qr_signed: boolean | null;
  upi_qr_image: string | null;
  upi_qr_mode: string | null;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// A UPI bill is "being paid now" for this long after billing (counter + print).
const UPI_COUNTER_WINDOW_MS = 30 * 60 * 1000;
function isRecent(iso: string) {
  return Date.now() - Date.parse(iso) < UPI_COUNTER_WINDOW_MS;
}

export async function PaymentQr({
  store,
  amountDue,
  billNo,
  billTotal,
  paymentMode,
  billedAt,
  cancelled,
  variant,
}: {
  store: StorePaymentQr | null;
  amountDue: number;
  billNo: string;
  billTotal: number;
  paymentMode: string;
  billedAt: string;
  cancelled: boolean;
  variant: "a4" | "thermal";
}) {
  if (!store || cancelled) return null;
  const hasCode = Boolean(store.upi_vpa && store.upi_qr_payload);
  if (!hasCode && !store.upi_qr_image) return null;

  const due = Math.max(0, Math.round(amountDue * 100) / 100);
  const payingByUpiNow = due <= 0 && paymentMode === "upi" && isRecent(billedAt);
  const amount = due > 0 ? due : payingByUpiNow ? Math.round(billTotal * 100) / 100 : 0;
  if (amount <= 0 && store.upi_qr_mode === "due") return null;

  const size = variant === "a4" ? 96 : 120;
  let qrSvg: string | null = null;
  // Only a code we generate can carry the amount (not a signed code, not a cropped image).
  let amountInQr = false;
  if (hasCode) {
    const payload = upiPayloadForBill(
      { payload: store.upi_qr_payload as string, signed: Boolean(store.upi_qr_signed) },
      amount > 0 ? amount : null,
      `Bill ${billNo}`,
    );
    amountInQr = amount > 0 && !store.upi_qr_signed;
    qrSvg = await QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 0, width: size });
  }

  const heading =
    due > 0 ? `Scan & pay ${rupees(due)}` : payingByUpiNow ? `UPI payment: ${rupees(amount)}` : "✓ Paid, thank you";
  // A UPI bill is often marked "UPI" only after the customer already paid
  // (scanned the counter standee), and its print / WhatsApp PDF reaches them
  // right after. Say plainly not to pay again.
  const sub = payingByUpiNow
    ? "Already paid? No need to scan again."
    : amount > 0
      ? amountInQr
        ? "Any UPI app: GPay, PhonePe, Paytm, BHIM"
        : "Enter the amount in your UPI app"
      : "Scan to pay us next time";

  const code = qrSvg ? (
    // Trusted output of the qrcode library (pure SVG markup, no user HTML).
    <div style={{ width: size, height: size }} className="shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={store.upi_qr_image as string} alt="Payment QR" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />
  );

  if (variant === "thermal") {
    return (
      <div className="mt-2 flex flex-col items-center gap-1 text-center">
        <div className="text-[11px] font-bold">{heading}</div>
        {code}
        {store.upi_vpa ? <div className="text-[10px]">UPI: {store.upi_vpa}</div> : null}
        <div className="text-[9px]">{sub}</div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {code}
      <div className="min-w-0 text-[10px] leading-snug text-gray-700">
        <div className="text-[11px] font-bold text-gray-900">{heading}</div>
        {store.upi_payee_name ? <div className="truncate font-medium uppercase">{store.upi_payee_name}</div> : null}
        {store.upi_vpa ? <div className="break-all">UPI: {store.upi_vpa}</div> : null}
        <div className="mt-0.5 text-gray-500">{sub}</div>
      </div>
    </div>
  );
}
