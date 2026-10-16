import type { Metadata } from "next";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { readPayToken } from "@/lib/pay-link";
import { upiPayloadForBill } from "@/lib/upi";
import { BrandLogo } from "@/components/brand-logo";

// Public "pay your dues" page a store sends to an udhaar customer on WhatsApp.
// No login: the signed token (lib/pay-link.ts) names the store + customer.
// The amount is the customer's LIVE outstanding balance, so a partly paid
// customer is never asked for an old figure, and a settled one sees "no dues".
// Doubles as a mini statement (recent udhaar bills), printable from the browser.

export const metadata: Metadata = {
  title: "Pay your dues",
  robots: { index: false, follow: false },
};

type Lang = "en" | "hi" | "mr";
const COPY: Record<Lang, Record<string, string>> = {
  en: { retry: "We couldn't load this page right now. Please refresh in a moment.", due: "Amount due", noDues: "No dues. Thank you!", scan: "Scan with any UPI app", open: "Pay with UPI app", afterPay: "After paying, please tell the store so they can record it.", enterAmount: "Enter the amount in your UPI app.", recent: "Recent bills on credit", bill: "Bill", date: "Date", amount: "Amount", pending: "Pending", expired: "This payment link has expired or is not valid. Please ask the store for a new one.", contact: "Please contact the store to pay", for: "for" },
  hi: { retry: "यह पेज अभी लोड नहीं हो सका। कृपया थोड़ी देर में रीफ़्रेश करें।", due: "बाकी राशि", noDues: "कोई बकाया नहीं। धन्यवाद!", scan: "किसी भी UPI ऐप से स्कैन करें", open: "UPI ऐप से भुगतान करें", afterPay: "भुगतान के बाद दुकान को बता दें, ताकि वे इसे दर्ज कर सकें।", enterAmount: "अपने UPI ऐप में राशि डालें।", recent: "उधार पर हाल के बिल", bill: "बिल", date: "तारीख़", amount: "राशि", pending: "बाकी", expired: "यह भुगतान लिंक पुराना हो गया है या सही नहीं है। कृपया दुकान से नया लिंक माँगें।", contact: "भुगतान के लिए कृपया दुकान से संपर्क करें", for: "" },
  mr: { retry: "हे पेज आत्ता लोड होऊ शकलं नाही. कृपया थोड्या वेळाने रिफ्रेश करा.", due: "बाकी रक्कम", noDues: "कोणतीही बाकी नाही. धन्यवाद!", scan: "कोणत्याही UPI ॲपने स्कॅन करा", open: "UPI ॲपने पैसे भरा", afterPay: "पैसे भरल्यानंतर दुकानाला कळवा, म्हणजे ते नोंद करतील.", enterAmount: "तुमच्या UPI ॲपमध्ये रक्कम टाका.", recent: "उधारीवरची अलीकडची बिलं", bill: "बिल", date: "तारीख", amount: "रक्कम", pending: "बाकी", expired: "ही पेमेंट लिंक जुनी झाली आहे किंवा योग्य नाही. कृपया दुकानाकडून नवीन लिंक मागा.", contact: "पैसे भरण्यासाठी कृपया दुकानाशी संपर्क करा", for: "" },
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">{children}</div>
    </main>
  );
}

export default async function PayPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const ref = readPayToken(decodeURIComponent(token));
  if (!ref) {
    return (
      <Shell>
        <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm">{COPY.en.expired}</div>
      </Shell>
    );
  }

  const admin = createAdminClient();
  const [{ data: store, error: storeErr }, { data: customer, error: customerErr }, { data: prefs }, { data: bills }] = await Promise.all([
    admin
      .from("stores")
      .select("name, phone, logo_image, upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image")
      .eq("id", ref.storeId)
      .maybeSingle<{ name: string; phone: string | null; logo_image: string | null; upi_vpa: string | null; upi_payee_name: string | null; upi_qr_payload: string | null; upi_qr_signed: boolean; upi_qr_image: string | null }>(),
    admin
      .from("customers")
      .select("name, credit_balance, store_id")
      .eq("id", ref.customerId)
      .maybeSingle<{ name: string; credit_balance: number; store_id: number }>(),
    admin.from("store_email_settings").select("language").eq("store_id", ref.storeId).maybeSingle<{ language: string }>(),
    admin
      .from("sales")
      .select("sale_number, sale_date, total, amount_paid")
      .eq("store_id", ref.storeId)
      .eq("customer_id", ref.customerId)
      .eq("status", "completed")
      .order("sale_date", { ascending: false })
      .limit(20)
      .returns<{ sale_number: string; sale_date: string; total: number; amount_paid: number }[]>(),
  ]);

  const lang: Lang = prefs?.language === "hi" || prefs?.language === "mr" ? prefs.language : "en";
  const t = COPY[lang];
  // A database hiccup must not tell the customer their link "expired".
  if (storeErr || customerErr) {
    return (
      <Shell>
        <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm">{t.retry}</div>
      </Shell>
    );
  }
  if (!store || !customer || customer.store_id !== ref.storeId) {
    return (
      <Shell>
        <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm">{t.expired}</div>
      </Shell>
    );
  }

  const due = Math.max(0, Math.round(Number(customer.credit_balance) * 100) / 100);
  // Udhaar payments clear the oldest bills first, so what is still owed is made
  // of the most recent credit bills. Walk back from the newest until they
  // account for the live balance; the last one may be only partly pending.
  const creditBills: { sale_number: string; sale_date: string; pending: number }[] = [];
  let left = due;
  for (const b of bills ?? []) {
    if (left <= 0.009 || creditBills.length >= 5) break;
    const unpaid = Number(b.total) - Number(b.amount_paid);
    if (unpaid <= 0.009) continue;
    const pending = Math.min(unpaid, left);
    creditBills.push({ sale_number: b.sale_number, sale_date: b.sale_date, pending });
    left -= pending;
  }
  const payload =
    store.upi_qr_payload && due > 0
      ? upiPayloadForBill({ payload: store.upi_qr_payload, signed: Boolean(store.upi_qr_signed) }, due, `Dues ${customer.name}`.slice(0, 50))
      : null;
  const qrSvg = payload ? await QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 1, width: 240 }) : null;
  const amountInQr = Boolean(payload) && !store.upi_qr_signed;

  return (
    <Shell>
      <div className="flex items-center gap-3">
        {store.logo_image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.logo_image} alt="" className="h-12 max-w-[96px] object-contain rounded-lg border border-border/60 p-0.5" />
        ) : (
          <BrandLogo variant="icon" width={40} height={40} />
        )}
        <div>
          <p className="font-heading text-lg font-bold leading-tight">{store.name}</p>
          {store.phone ? <p className="text-xs text-muted-foreground">{store.phone}</p> : null}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <p className="text-sm text-muted-foreground">
          {customer.name}
        </p>
        {due > 0 ? (
          <>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t.due}</p>
            <p className="font-heading text-4xl font-bold text-primary">{rupees(due)}</p>
            {qrSvg ? (
              <div className="mx-auto mt-5 h-60 w-60 rounded-xl bg-white p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            ) : store.upi_qr_image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={store.upi_qr_image} alt="" className="mx-auto mt-5 h-60 w-60 rounded-xl bg-white object-contain p-2" />
            ) : (
              <p className="mt-5 text-sm">{t.contact}{store.phone ? `: ${store.phone}` : ""}</p>
            )}
            {qrSvg || store.upi_qr_image ? (
              <>
                <p className="mt-3 text-xs text-muted-foreground">{amountInQr ? t.scan : `${t.scan}. ${t.enterAmount}`}</p>
                {store.upi_vpa ? <p className="mt-1 text-xs font-medium">UPI: {store.upi_vpa}</p> : null}
              </>
            ) : null}
            {payload ? (
              <a
                href={payload}
                className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)]"
              >
                {t.open} · {rupees(due)}
              </a>
            ) : null}
            <p className="mt-4 text-xs text-muted-foreground">{t.afterPay}</p>
          </>
        ) : (
          <p className="mt-2 font-heading text-2xl font-bold text-primary">{t.noDues}</p>
        )}
      </div>

      {due > 0 && creditBills.length > 0 ? (
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t.recent}</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-1 font-medium">{t.bill}</th>
                <th className="pb-1 font-medium">{t.date}</th>
                <th className="pb-1 text-right font-medium">{t.pending}</th>
              </tr>
            </thead>
            <tbody>
              {creditBills.map((b) => (
                <tr key={b.sale_number} className="border-t border-dashed border-border">
                  <td className="py-1.5">{b.sale_number}</td>
                  <td className="py-1.5">
                    {new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(b.sale_date))}
                  </td>
                  <td className="py-1.5 text-right font-medium">{rupees(Math.round(b.pending * 100) / 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
        <span>Powered by</span>
        <BrandLogo variant="header" height={18} />
      </div>
    </Shell>
  );
}
