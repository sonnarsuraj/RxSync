import { PLAN_PRICE } from "@/lib/plans";
import { siteUrl } from "@/lib/seo";

// A plain-text summary for AI assistants and crawlers. Every fact here is something the product does today; prices come
// from the same constants as the pricing section, so this can never disagree with the page.
export function GET() {
  const base = siteUrl();
  const text = `# RxSync

> RxSync is cloud-based pharmacy billing, stock and GST software for Indian medical stores. It runs in a web browser on a computer, laptop, tablet or phone, in English, Hindi and Marathi.

## What it does
- Billing with barcode scanning; A4 invoices and 80mm thermal receipts; bills shared as PDF on WhatsApp; UPI payment QR on bills
- Stock by batch with expiry dates (first-expiry-first-out), low-stock and near-expiry alerts, reorder suggestions
- GST invoices, returns and credit notes; Schedule H/H1 register
- Udhaar (customer credit) ledger, payment promises and reminders; supplier payables, purchases and cheques
- Daily cash book, reports, profit and loss, daily summary email
- Staff logins with roles (owner, pharmacist, accountant, sales staff) on the 12-month plan
- Import of medicines, customers, suppliers and supplier bills from Excel or CSV files

## Who it is for
Independent pharmacies and medical stores in India that want simple billing, expiry control and udhaar tracking.

## Pricing
- 14-day free trial with every feature, no card needed
- 6 months: Rs ${PLAN_PRICE["6m"].toLocaleString("en-IN")} (one payment, owner login only)
- 12 months: Rs ${PLAN_PRICE["12m"].toLocaleString("en-IN")} (one payment, includes staff logins)

## Limits
- Needs an internet connection to work
- No built-in e-commerce, bank integration or direct distributor-to-distributor ordering

## Moving from other software
Export your medicine, customer and supplier lists to Excel or CSV from your old software and upload them to RxSync. RxSync shows what it will import before saving. Details: ${base}/marg-alternative

## Links
- Home: ${base}/
- Hindi: ${base}/hi
- Marathi: ${base}/mr
- FAQ: ${base}/faq
- Terms: ${base}/terms
- Privacy: ${base}/privacy
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
