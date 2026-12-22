import Link from "next/link";
import { isOldPricingEra } from "@/lib/gst-calculations";
import { FilePenLine, History, Receipt, RotateCcw } from "lucide-react";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, numberToWords } from "@/lib/utils";
import { getSaleEditBlock, formatIstDateTime } from "@/lib/sale-edit";
import { PrintButton } from "./print-button";
import { PaperSizeToggle } from "./paper-size-toggle";
import { PAPER_COOKIE, parsePaper, fitsOnePage } from "./paper";
import { EditsDisplayToggle, EDITS_COOKIE } from "./edits-display-toggle";
import { ReturnItemsDialog } from "./return-items-dialog";
import { ReturnsDisplayToggle } from "./returns-display";
import { EditPaymentButton } from "./edit-payment-button";
import { CancelBillButton } from "./cancel-bill-button";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import { PaymentQr, type StorePaymentQr } from "@/components/payment-qr";
import { billDueSummary, todayInIndia } from "@/lib/bill-due";
import { normalizeGstin, placeOfSupply } from "@/lib/gst-states";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InvoiceNotices } from "./invoice-notices";
import { FitSheet } from "./fit-sheet";
import { isSplitPayment, paymentModeLabel } from "@/lib/payment-split";

type Customer = {
  name: string;
  phone: string | null;
  address: string | null;
  gst_number: string | null;
  fssai_number: string | null;
  drug_license_no: string | null;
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
  drug_license_no: string | null;
  logo_image: string | null;
  signature_image: string | null;
  invoice_watermark: string | null;
} & StorePaymentQr;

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
    company: string | null;
    pack_size: number;
  } | null;
  medicine_batches: {
    batch_no: string;
    expiry_date: string;
  } | null;
};

type SaleRevisionChange = {
  medicine_name: string;
  batch_no: string;
  old_qty: number | null;
  new_qty: number | null;
  old_free: number | null;
  new_free: number | null;
  old_disc: number | null;
  new_disc: number | null;
  // Per-unit GST-inclusive rate; only on revisions saved after the rate-override migration.
  old_price?: number | null;
  new_price?: number | null;
};

type SaleRevision = {
  id: number;
  revision_no: number;
  edited_at: string;
  edited_by: string | null;
  reason: string;
  before_total: number;
  after_total: number;
  before_amount_paid: number;
  after_amount_paid: number;
  changes: SaleRevisionChange[];
  // Payment edits (update_sale_payment) store kind 'payment' with before/after mode + customer.
  before_snapshot: {
    kind?: string;
    payment_mode?: string;
    customer_id?: number | null;
    after?: { payment_mode?: string; customer_id?: number | null };
  } | null;
};

type GSTSummaryRow = {
  rate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
};

export default async function InvoicePage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paper?: string; edits?: string }>;
}) {
  const params = await props.params;
  // Paper size: ?paper=a4|a5|a5p wins, otherwise the size this browser used last time (cookie), else A4.
  const { paper: paperParam, edits: editsParam } = await props.searchParams;
  const cookieStore = await cookies();
  const savedPaper = cookieStore.get(PAPER_COOKIE)?.value;
  // Edited bills: ?edits=clean|marked wins, otherwise this browser's last choice, else clean.
  const editsView: "clean" | "marked" = (editsParam ?? cookieStore.get(EDITS_COOKIE)?.value) === "marked" ? "marked" : "clean";
  const paper = parsePaper(paperParam ?? savedPaper);
  // A5 either way round is a half sheet: no fixed 400px item area, the sheet is one page tall instead.
  const halfSheet = paper !== "a4";
  const saleId = parseInt(params.id, 10);
  if (isNaN(saleId)) return notFound();

  const supabase = await createClient();

  const { data: sale, error } = await supabase
    .from("sales")
    .select(`
      *,
      customers (name, phone, address, gst_number, fssai_number, drug_license_no),
      stores (name, address, phone, gstin, drug_license_no, logo_image, signature_image, invoice_watermark, invoice_title, invoice_footer_text, invoice_notes, signature_url, bank_details, upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image, upi_qr_mode),
      sale_items (
        id,
        quantity,
        free_quantity,
        mrp,
        discount_percent,
        unit_price,
        line_total,
        gst_percent,
        medicines (name, hsn_code, company, pack_size),
        medicine_batches (batch_no, expiry_date)
      )
    `)
    .eq("id", saleId)
    .single();

  if (error || !sale) return notFound();

  const customer = sale.customers as unknown as Customer | null;

  // "Sales Man" is whoever billed it (sales.user_id), not a fixed label.
  const { data: seller } = sale.user_id
    ? await supabase.from("profiles").select("full_name").eq("id", sale.user_id).maybeSingle()
    : { data: null };
  const salesmanName = seller?.full_name?.trim() || "—";
  const store = sale.stores as unknown as Store | null;
  const items = (sale.sale_items as unknown as SaleItem[]) || [];

  const { data: returnedRows } = await supabase
    .from("sale_return_items")
    .select("sale_item_id, quantity, refund_amount")
    .in("sale_item_id", items.map((item) => item.id));
  const returnedByItem = new Map<number, number>();
  const refundByItem = new Map<number, number>();
  for (const row of returnedRows ?? []) {
    returnedByItem.set(row.sale_item_id, (returnedByItem.get(row.sale_item_id) ?? 0) + row.quantity);
    refundByItem.set(row.sale_item_id, (refundByItem.get(row.sale_item_id) ?? 0) + Number(row.refund_amount));
  }
  // A return never edits the bill itself (the tax invoice stays as issued; the
  // credit note is the separate document), so list them on screen — otherwise
  // a successful return looks like it did nothing here.
  const { data: saleReturns } = await supabase
    .from("sale_returns")
    .select("id, return_number, return_date, total_refund, sale_return_items (quantity, sale_item_id)")
    .eq("sale_id", saleId)
    .order("return_date", { ascending: true })
    .returns<
      {
        id: number;
        return_number: string;
        return_date: string;
        total_refund: number;
        sale_return_items: { quantity: number; sale_item_id: number }[];
      }[]
    >();
  const itemNameById = new Map(items.map((item) => [item.id, item.medicines?.name ?? "Unknown"]));
  const totalRefunded = (saleReturns ?? []).reduce((sum, r) => sum + Number(r.total_refund), 0);
  // What the customer's copy must show after returns. The tax invoice's own
  // figures (lines, GST, GRAND TOTAL) stay as issued — GST requires a return
  // to be a credit note against the original invoice, not a rewrite — so the
  // print/PDF/receipt add the returns on top: per line, and LESS RETURNS →
  // NET AMOUNT under the grand total.
  const hasReturns = totalRefunded > 0;
  const netAfterReturns = Math.round((Number(sale.total) - totalRefunded) * 100) / 100;
  // Store owner's choice (asked after each return, switchable on this page):
  // "clean" prints the bill as it stands now — remaining items, recalculated
  // totals, no return marks; "marked" prints the original lines with the
  // returns marked, LESS RETURNS and NET AMOUNT.
  const returnsDisplay: "clean" | "marked" =
    (sale as { returns_display?: string | null }).returns_display === "marked" ? "marked" : "clean";
  const showReturnMarks = hasReturns && returnsDisplay === "marked";
  const cleanReturns = hasReturns && returnsDisplay === "clean";
  const returnNumbers = (saleReturns ?? []).map((r) => r.return_number).join(", ");
  const returnBill = {
    total: Number(sale.total),
    discountAmount: Number(sale.discount_amount),
    isOldEra: isOldPricingEra(sale.sale_date),
  };
  const returnableItems = items.map((item) => ({
    saleItemId: item.id,
    medicineName: item.medicines?.name ?? "Unknown",
    returnable: item.quantity + item.free_quantity - (returnedByItem.get(item.id) ?? 0),
    line: {
      quantity: item.quantity,
      freeQuantity: item.free_quantity,
      unitPrice: Number(item.unit_price),
      discountPercent: Number(item.discount_percent),
      gstPercent: Number(item.gst_percent),
    },
  }));

  const dueSummary = await billDueSummary(supabase, sale);
  const amountDue = dueSummary.due;
  // The customer's other unpaid bills, printed under this bill's totals. Live balance (as on today), so it is
  // labelled "other bills", never "previous balance": a reprinted old bill would include bills made after it.
  const otherBillsDue = sale.status === "cancelled" ? 0 : dueSummary.otherBillsDue;
  const asOnToday = todayInIndia();

  const profile = await getCurrentProfile();
  const canChooseReturnsDisplay = ["owner", "pharmacist", "accountant"].includes(profile?.role ?? "");
  const isCompleted = sale.status === "completed";
  const isCancelled = sale.status === "cancelled";
  const canCancel =
    isCompleted &&
    returnedByItem.size === 0 &&
    !!profile &&
    ["owner", "pharmacist", "platform_admin"].includes(profile.role);

  const cancelledBanner = isCancelled ? (
    <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-center text-destructive">
      <p className="text-base font-bold uppercase tracking-widest">Cancelled</p>
      <p className="text-xs text-destructive/80 mt-0.5">
        {sale.cancelled_at ? formatDate(sale.cancelled_at) : null}
        {sale.cancel_reason ? ` · ${sale.cancel_reason}` : null}
      </p>
    </div>
  ) : null;

  // Edit Bill: button only when edit_sale would accept it; the "Edited" tag
  // and revision history are on-screen only (print:hidden, outside
  // #invoice-print-sheet) — the printed/shared invoice shows just the
  // current bill.
  const tEdit = await getTranslations("EditBill");
  const editBlock = getSaleEditBlock({
    role: profile?.role,
    status: sale.status,
    saleDate: sale.sale_date,
    hasReturns: (saleReturns?.length ?? 0) > 0,
  });
  const canEdit = editBlock === null;
  // Edit Payment: owner/pharmacist on a completed bill (update_sale_payment enforces the same).
  const canEditPayment = isCompleted && (profile?.role === "owner" || profile?.role === "pharmacist");
  const editCount = Number(sale.edit_count ?? 0);
  const { data: revisions } =
    editCount > 0
      ? await supabase
          .from("sale_revisions")
          .select("id, revision_no, edited_at, edited_by, reason, before_total, after_total, before_amount_paid, after_amount_paid, changes, before_snapshot")
          .eq("sale_id", saleId)
          .order("revision_no", { ascending: false })
          .returns<SaleRevision[]>()
      : { data: null };
  const editorIds = [...new Set((revisions ?? []).map((r) => r.edited_by).filter((id): id is string => !!id))];
  const { data: editors } = editorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", editorIds)
    : { data: null };
  const tBilling = await getTranslations("Billing");
  const modeLabel = (mode?: string) =>
    mode === "cash" ? tBilling("paymentCash")
      : mode === "card" ? tBilling("paymentCard")
        : mode === "upi" ? tBilling("paymentUpi")
          : mode === "credit" ? tBilling("paymentCredit")
            : "—";
  const revisionCustomerIds = [
    ...new Set(
      (revisions ?? [])
        .filter((r) => r.before_snapshot?.kind === "payment")
        .flatMap((r) => [r.before_snapshot?.customer_id, r.before_snapshot?.after?.customer_id])
        .filter((id): id is number => typeof id === "number"),
    ),
  ];
  const { data: revisionCustomers } = revisionCustomerIds.length
    ? await supabase.from("customers").select("id, name").in("id", revisionCustomerIds)
    : { data: null };
  const customerNameById = new Map((revisionCustomers ?? []).map((c) => [Number(c.id), c.name as string]));
  const editorName = new Map((editors ?? []).map((p) => [p.id as string, (p.full_name as string | null)?.trim() || "—"]));

  // "With changes" copy: list what each bill edit changed under the items. Payment-only edits don't
  // change the bill's lines, so they are left out of this list.
  const billEdits = [...(revisions ?? [])].filter((r) => r.before_snapshot?.kind !== "payment" && r.changes.length > 0).reverse();
  const showEditMarks = editsView === "marked" && billEdits.length > 0;
  const describeChange = (c: SaleRevision["changes"][number]) => {
    const extras = (free: number | null, disc: number | null) =>
      [free ? tEdit("history.freeSuffix", { free }) : null, disc ? tEdit("history.discSuffix", { disc }) : null].filter(Boolean).join(", ");
    const withExtras = (qty: number | null, free: number | null, disc: number | null) => {
      const extra = extras(free, disc);
      return extra ? `${qty} (${extra})` : String(qty);
    };
    if (c.old_qty === null) return tEdit("history.lineAdded", { name: c.medicine_name, qty: withExtras(c.new_qty, c.new_free, c.new_disc) });
    if (c.new_qty === null) return tEdit("history.lineRemoved", { name: c.medicine_name, qty: withExtras(c.old_qty, c.old_free, c.old_disc) });
    const paise = (v: number | null | undefined) => (v == null ? null : Math.round(Number(v) * 100));
    const oldP = paise(c.old_price);
    const newP = paise(c.new_price);
    const rate = oldP != null && newP != null && oldP !== newP
      ? tEdit("history.rateChange", { from: formatCurrency(oldP / 100), to: formatCurrency(newP / 100) })
      : null;
    const from = withExtras(c.old_qty, c.old_free, c.old_disc);
    const to = withExtras(c.new_qty, c.new_free, c.new_disc);
    if (rate && from === to) return `${c.medicine_name}: ${rate}`;
    const line = tEdit("history.lineChanged", { name: c.medicine_name, from, to });
    return rate ? `${line}, ${rate}` : line;
  };

  const editBillLink = canEdit ? (
    <Button
      variant="outline"
      size="sm"
      className="gap-2 shadow-xs"
      render={<Link href={`/dashboard/sales/${sale.id}/edit`} />}
    >
      <FilePenLine className="h-4 w-4 shrink-0" />
      <span>{tEdit("editBill")}</span>
    </Button>
  ) : null;

  const invoiceTitle = store?.invoice_title || "TAX INVOICE";
  const footerText = store?.invoice_footer_text || "Thank you for your business!";
  
  // The database previously defaulted to "does not require a signature", which contradicts
  // our new formal signature boxes. If it's still the exact default, we override it with standard T&C.
  const defaultNote = "This is a computer generated invoice and does not require a signature.";
  const termsText = store?.invoice_notes === defaultNote
    ? "Goods once sold will not be taken back or exchanged.\nBills not paid due date will attract 24% interest."
    : (store?.invoice_notes || "Goods once sold will not be taken back or exchanged.\nBills not paid due date will attract 24% interest.");

  // Sales before 2026-07-16 were created by the pre-reverse-calc create_sale,
  // which treated unit_price as EXCLUSIVE of GST — see brain.md. line_total
  // (a generated column, quantity*unit_price) also ignores discount_percent
  // entirely in both eras, so it can't be used directly for either the
  // per-row Amount or this summary — both must be recomputed net of discount
  // and branched by era, mirroring create_sale/create_sale_return exactly.
  const isOldEra = isOldPricingEra(sale.sale_date);

  const lineNetInclusive = (item: SaleItem) => {
    const gross = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
    return isOldEra ? gross * (1 + item.gst_percent / 100) : gross;
  };
  const lineTaxable = (item: SaleItem) => {
    const gross = item.quantity * item.unit_price * (1 - item.discount_percent / 100);
    return isOldEra ? gross : gross / (1 + item.gst_percent / 100);
  };

  // Tax summary by rate. Built from the lines, net of the bill-level discount
  // (same ratio create_sale applies), then reconciled so its totals equal the
  // bill's stored figures to the paisa (rounding each line separately used to
  // print 664.30 here against 664.29 in the totals). Interstate bills (the
  // sales_apply_place_of_supply trigger moved the tax to IGST) get one IGST
  // column instead of CGST + SGST.
  const storedCgst = Number(sale.cgst_amount);
  const storedSgst = Number(sale.sgst_amount);
  const storedIgst = Number(sale.igst_amount ?? 0);
  const isInterstate = storedIgst > 0;
  const preDiscountTotal = items.reduce((sum, item) => sum + lineNetInclusive(item), 0);
  const discountRatio = preDiscountTotal > 0 ? Math.min(1, Math.max(0, Number(sale.discount_amount) / preDiscountTotal)) : 0;

  // Share of each line still with the customer after returns (clean mode
  // only): 1 − refund ÷ the line's post-discount value — the same proration
  // create_sale_return used to compute that refund.
  const remainingFactor = (item: SaleItem) => {
    if (!cleanReturns) return 1;
    const returned = returnedByItem.get(item.id) ?? 0;
    if (returned >= item.quantity + item.free_quantity) return 0;
    const full = lineNetInclusive(item) * (1 - discountRatio);
    if (full <= 0) return 1;
    return Math.min(1, Math.max(0, 1 - (refundByItem.get(item.id) ?? 0) / full));
  };

  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const item of items) {
    // A line returned in full has no rate row on the updated invoice.
    if (remainingFactor(item) === 0) continue;
    const rate = item.gst_percent || 0;
    const inclusive = lineNetInclusive(item) * (1 - discountRatio) * remainingFactor(item);
    const taxable = lineTaxable(item) * (1 - discountRatio) * remainingFactor(item);
    const row = byRate.get(rate) ?? { taxable: 0, tax: 0 };
    row.taxable += taxable;
    row.tax += inclusive - taxable;
    byRate.set(rate, row);
  }
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const gstSummary: GSTSummaryRow[] = [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rate, v]) => {
      const tax = round2(v.tax);
      const half = round2(tax / 2);
      return isInterstate
        ? { rate, taxableValue: round2(v.taxable), cgst: 0, sgst: 0, igst: tax }
        : { rate, taxableValue: round2(v.taxable), cgst: half, sgst: round2(tax - half), igst: 0 };
    });
  // Put any leftover paisa on the biggest row so every column total matches the bill.
  if (gstSummary.length > 0) {
    const biggest = gstSummary.reduce((a, b) => (b.taxableValue > a.taxableValue ? b : a));
    const settle = (key: "taxableValue" | "cgst" | "sgst" | "igst", target: number) => {
      const diff = round2(target - gstSummary.reduce((sum, r) => sum + r[key], 0));
      biggest[key] = round2(biggest[key] + diff);
    };
    if (cleanReturns) {
      // Recalculated bill: tax per rate as computed; taxable value takes the
      // leftover paisa so taxable + tax equals the net amount exactly.
      const taxSum = gstSummary.reduce((sum, r) => sum + r.cgst + r.sgst + r.igst, 0);
      settle("taxableValue", round2(netAfterReturns - taxSum));
    } else {
      settle("taxableValue", Number(sale.subtotal));
      settle("cgst", storedCgst);
      settle("sgst", storedSgst);
      settle("igst", storedIgst);
    }
  }
  const sumSummary = (key: "cgst" | "sgst" | "igst") => round2(gstSummary.reduce((sum, r) => sum + r[key], 0));
  const shownCgst = cleanReturns ? sumSummary("cgst") : storedCgst;
  const shownSgst = cleanReturns ? sumSummary("sgst") : storedSgst;
  const shownIgst = cleanReturns ? sumSummary("igst") : storedIgst;
  const shownTotal = cleanReturns ? netAfterReturns : Number(sale.total);
  const shownSubtotal = cleanReturns ? round2(netAfterReturns - shownCgst - shownSgst - shownIgst) : Number(sale.subtotal);
  // Returns refund their share of the bill discount, so what's left of it scales with the bill.
  const shownDiscount =
    cleanReturns && Number(sale.total) > 0
      ? round2((Number(sale.discount_amount) * netAfterReturns) / Number(sale.total))
      : Number(sale.discount_amount);
  const shownItems = cleanReturns
    ? items.filter((item) => (returnedByItem.get(item.id) ?? 0) < item.quantity + item.free_quantity)
    : items;
  // Returned units come off the paid quantity first, then the free units.
  const shownQty = (item: SaleItem) =>
    cleanReturns ? Math.max(0, item.quantity - (returnedByItem.get(item.id) ?? 0)) : item.quantity;
  const shownFree = (item: SaleItem) => {
    if (!cleanReturns) return item.free_quantity;
    const returned = returnedByItem.get(item.id) ?? 0;
    return returned <= item.quantity ? item.free_quantity : Math.max(0, item.quantity + item.free_quantity - returned);
  };
  const shownLineAmount = (item: SaleItem) => round2(lineNetInclusive(item) * remainingFactor(item));
  // Long bill -> print page by page (header row repeats, rows never split, totals block kept whole) instead of the
  // one-page stretched layout, which breaks across pages. See fitsOnePage in ./paper.ts.
  const printFlow = !fitsOnePage(
    paper,
    shownItems.map((item) => item.medicines?.name ?? ""),
    (showEditMarks ? billEdits.reduce((n, r) => n + 2 + r.changes.length, 0) : 0) +
      // RECEIVED / BALANCE DUE / OTHER BILLS / TOTAL OUTSTANDING rows make the totals block taller.
      (!isCancelled && amountDue > 0 ? 1 : 0) + (otherBillsDue > 0 ? 1 : 0),
    gstSummary.length,
  );
  const customerGstin = normalizeGstin(customer?.gst_number);
  const supplyPlace = customerGstin ? placeOfSupply(customerGstin) : null;

  const showReturnsToggle = hasReturns && canChooseReturnsDisplay;
  const returnsToggle = showReturnsToggle ? <ReturnsDisplayToggle saleId={sale.id} current={returnsDisplay} /> : null;
  const invoiceNotices = (
    <InvoiceNotices
      revisions={revisions}
      editCount={editCount}
      lastEditedAt={sale.last_edited_at}
      editorNames={Object.fromEntries(editorName)}
      customerNames={Object.fromEntries(customerNameById)}
      modeLabels={{
        cash: tBilling("paymentCash"),
        card: tBilling("paymentCard"),
        upi: tBilling("paymentUpi"),
        credit: tBilling("paymentCredit"),
      }}
      saleReturns={saleReturns}
      originalTotal={Number(sale.total)}
      totalRefunded={totalRefunded}
      netAfterReturns={netAfterReturns}
      itemNames={Object.fromEntries(itemNameById)}
    />
  );
  // Owners with no payment QR saved: bills print without one, and nothing else tells them. On screen only.
  const tCommonQr = await getTranslations("Common");
  const storeHasQr = Boolean((store as StorePaymentQr | null)?.upi_qr_payload || (store as StorePaymentQr | null)?.upi_qr_image);
  const qrSetupHint =
    profile?.role === "owner" && store && !storeHasQr && !isCancelled ? (
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs print:hidden">
        <span className="text-muted-foreground">{tCommonQr("qrSetupHint")}</span>
        <Link href="/dashboard/settings?tab=payments" className="font-semibold text-primary underline underline-offset-2">
          {tCommonQr("qrSetupLink")}
        </Link>
      </div>
    ) : null;
  const noticesElement = (
    <>
      {qrSetupHint}
      {returnsToggle ? <div className="mb-3 print:hidden">{returnsToggle}</div> : null}
      {invoiceNotices}
    </>
  );

  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          /* Orientation only: the printer's own paper (A4 / A5 / Letter) decides the size and the bill scales to it
             (globals.css). margin 0 = no room for Chrome's date / web-address headers and footers, so they never
             print even when that box is ticked; the white border comes from the body padding instead (cloned on
             every page of a long bill), which keeps the bill clear of the printer's unprintable edge. */
          /* The bottom 7mm margin carries "INV-… · Page 1 of 2" on every sheet, so the loose pages of a long bill can
             be told apart and put back in order (an author page box also keeps Chrome's own footer out). */
          @page {
            size: ${paper === "a5" ? "landscape" : "portrait"};
            margin: 0 0 7mm 0;
            @bottom-center {
              content: "${String(sale.sale_number ?? "").replace(/[^A-Za-z0-9/_-]/g, "")} · Page " counter(page) " of " counter(pages);
              font-family: Arial, sans-serif;
              font-size: 8pt;
              color: #555;
            }
          }
          :root { --print-pad: ${paper === "a4" ? "8mm" : "5mm"}; }
          body {
            padding: var(--print-pad) var(--print-pad) 0 !important;
            box-decoration-break: clone;
            -webkit-box-decoration-break: clone;
          }
        }
      `}} />
      {/* --- MOBILE VIEW (Native card layout for smartphones < sm) --- */}
      <div className="block sm:hidden print:hidden p-4 space-y-4 bg-background min-h-dvh text-foreground">
        {/* Top Control Bar Card */}
        <div className="flex flex-col gap-3.5 rounded-xl border border-border bg-card p-4 shadow-xs text-card-foreground">
          {customer && sale.customer_id ? (
            <div className="flex items-center justify-end pb-2 border-b border-border/60">
              <Link
                href={`/dashboard/customers/${sale.customer_id}`}
                className="text-xs text-primary font-medium hover:underline truncate max-w-[150px]"
                title={`Go to ${customer.name}`}
              >
                {customer.name}
              </Link>
            </div>
          ) : null}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{invoiceTitle}</span>
              <h1 className="font-heading text-xl font-bold text-foreground">#{sale.sale_number}</h1>
              <p className="text-xs text-muted-foreground">{formatDate(sale.sale_date)}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
              {isCancelled ? (
                <Badge variant="destructive">Cancelled</Badge>
              ) : amountDue > 0 ? (
                <Badge variant="warning">Due {formatCurrency(amountDue)}</Badge>
              ) : (
                <Badge variant="success">Paid · {isSplitPayment(sale) ? `${modeLabel("cash")} + ${modeLabel("upi")}` : modeLabel(sale.payment_mode)}</Badge>
              )}
              <span className="max-w-[9rem] truncate text-xs text-muted-foreground">{salesmanName}</span>
            </div>
          </div>

          {/* Badges for Edit and Returns on Mobile */}
          {(editCount > 0 || hasReturns) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {editCount > 0 ? (
                <Badge variant="outline" className="gap-1 border-border bg-muted/60 text-foreground font-medium text-[11px]">
                  <History className="size-3 text-primary" />
                  <span>{tEdit("history.edited")} ({editCount})</span>
                </Badge>
              ) : null}
              {hasReturns ? (
                <Badge variant="outline" className="gap-1 border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 text-warning font-medium text-[11px]">
                  <RotateCcw className="size-3 text-warning" />
                  <span>{saleReturns?.length} {saleReturns?.length === 1 ? "Return" : "Returns"} (-{formatCurrency(totalRefunded)})</span>
                </Badge>
              ) : null}
            </div>
          )}

          {editCount > 0 ? (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
              <span className="text-xs font-medium text-muted-foreground">{tEdit("history.viewLabel")}</span>
              <EditsDisplayToggle view={editsView} />
            </div>
          ) : null}

          {/* Paper size (A4 / A5 half sheet) for printing from a phone or tablet too */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
            <span className="text-xs font-medium text-muted-foreground">Paper size</span>
            <PaperSizeToggle paper={paper} />
          </div>

          {/* Primary Action Buttons: Print & Share */}
          <div className="grid grid-cols-2 gap-2">
            <PrintButton className="w-full justify-center h-9" />
            <InvoiceShareDialog
              saleId={sale.id}
              billNo={sale.sale_number}
              customerName={customer?.name ?? "Cash Customer"}
              customerPhone={customer?.phone ?? null}
              total={sale.total}
              saleDateLabel={formatDate(sale.sale_date)}
              label="WhatsApp"
              className="w-full justify-center h-9"
            />
          </div>

          {/* Secondary Actions on Mobile */}
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              className="w-full justify-center h-9 gap-2 shadow-xs"
              render={<Link href={`/dashboard/sales/${sale.id}/invoice/receipt`} />}
            >
              <Receipt className="h-4 w-4 shrink-0" />
              <span>Thermal Receipt</span>
            </Button>

            {(canEdit || isCompleted || canEditPayment || canCancel) && (
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/40 [&>*]:w-full [&>*]:justify-center [&>*]:h-9">
                {editBillLink}
                {isCompleted ? (
                  <ReturnItemsDialog
                    saleId={sale.id}
                    returnsDisplay={returnsDisplay}
                    canChooseDisplay={canChooseReturnsDisplay}
                    items={returnableItems}
                    bill={returnBill}
                    hasCustomer={!!sale.customer_id}
                    className="w-full justify-center"
                  />
                ) : null}
                {canEditPayment ? <EditPaymentButton saleId={sale.id} className="w-full justify-center" /> : null}
                {canCancel ? (
                  <CancelBillButton
                    saleId={sale.id}
                    saleNumber={sale.sale_number}
                    total={sale.total}
                    className="w-full justify-center"
                  />
                ) : null}
              </div>
            )}
          </div>
        </div>

        {cancelledBanner}

        {/* Collapsible Notice Cards for Returns & Revisions */}
        {noticesElement}

        {/* Store & Customer Info */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs space-y-3 text-card-foreground">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Store</p>
              <p className="font-heading font-bold text-base text-primary truncate">{store?.name || "RxSync Pharmacy"}</p>
              {store?.phone && <p className="text-xs text-muted-foreground">Ph: {store.phone}</p>}
              <p className="text-xs font-medium text-foreground mt-0.5">GSTIN: {store?.gstin || "URP"}</p>
              {store?.drug_license_no ? <p className="text-xs text-muted-foreground truncate">D.L.: {store.drug_license_no}</p> : null}
            </div>
            <div className="min-w-0 flex-1 text-right">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Billed To</p>
              <p className="font-heading font-bold text-base text-foreground truncate">{customer?.name || "Cash Customer"}</p>
              {customer?.phone && <p className="text-xs text-muted-foreground">Ph: {customer.phone}</p>}
              {customerGstin ? <p className="text-xs text-foreground font-medium">GSTIN: {customerGstin}</p> : null}
              {sale.doctor_name ? (
                <p className="text-xs text-muted-foreground font-medium mt-1 truncate">
                  Dr. {sale.doctor_name}{sale.doctor_reg_no ? ` (Reg: ${sale.doctor_reg_no})` : ""}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Itemized List Cards */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">
            Items ({items.length})
          </p>
          {cleanReturns && shownItems.length === 0 ? (
            <p className="rounded-xl border border-border bg-card p-3 text-center text-sm font-semibold text-muted-foreground">
              All items on this bill were returned.
            </p>
          ) : null}
          {shownItems.map((item, idx) => {
            const mfg = item.medicines?.company?.substring(0, 8).toUpperCase() || "";
            const expDate = item.medicine_batches?.expiry_date 
              ? new Date(item.medicine_batches.expiry_date) 
              : null;
            const expStr = expDate ? `${(expDate.getMonth() + 1).toString().padStart(2, '0')}/${expDate.getFullYear().toString().slice(-2)}` : "—";
            const lineAmt = shownLineAmount(item);

            return (
              <div key={item.id} className="rounded-xl border border-border bg-card p-3.5 shadow-xs space-y-2 text-card-foreground">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-foreground leading-snug">
                      {idx + 1}. {item.medicines?.name}
                      {showReturnMarks && (returnedByItem.get(item.id) ?? 0) >= item.quantity + item.free_quantity ? (
                        <span className="ml-1 text-[10px] font-bold text-destructive">(RETURNED)</span>
                      ) : null}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                      {mfg && <span className="font-medium text-foreground">{mfg}</span>}
                      {item.medicines?.hsn_code && <span>HSN: {item.medicines.hsn_code}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-base text-foreground">{formatCurrency(lineAmt)}</p>
                    {showReturnMarks && refundByItem.get(item.id) ? (
                      <p className="text-[10px] font-semibold text-destructive">−{formatCurrency(refundByItem.get(item.id) ?? 0)} returned</p>
                    ) : null}
                    <p className="text-[10px] text-muted-foreground">GST {item.gst_percent}%</p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-border/50 text-xs text-center bg-muted/40 p-2 rounded-lg">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Qty</span>
                    <span className="font-bold text-foreground">{shownQty(item)}</span>
                    {shownFree(item) > 0 && <span className="text-[10px] text-primary font-medium block">+{shownFree(item)} free</span>}
                    {showReturnMarks && returnedByItem.get(item.id) ? (
                      <span className="text-[10px] font-semibold text-destructive block">−{returnedByItem.get(item.id)} ret.</span>
                    ) : null}
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Rate</span>
                    <span className="font-medium text-foreground">₹{item.unit_price.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Batch</span>
                    <span className="font-medium text-foreground truncate block">{item.medicine_batches?.batch_no || "—"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Exp</span>
                    <span className="font-medium text-foreground">{expStr}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Totals Summary Card */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs space-y-2.5 text-card-foreground">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Taxable value</span>
            <span>{formatCurrency(shownSubtotal)}</span>
          </div>
          {shownDiscount > 0 && (
            <div className="flex justify-between text-xs text-primary font-medium">
              <span>Discount</span>
              <span>-{formatCurrency(shownDiscount)}</span>
            </div>
          )}
          {isInterstate ? (
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>IGST</span>
              <span>{formatCurrency(shownIgst)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>CGST</span>
                <span>{formatCurrency(shownCgst)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>SGST</span>
                <span>{formatCurrency(shownSgst)}</span>
              </div>
            </>
          )}

          <div className="pt-2 border-t border-border flex justify-between items-center bg-secondary/80 border border-border text-foreground p-3.5 rounded-xl mt-2">
            <div>
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">Grand Total</span>
              <span className="text-[10px] text-muted-foreground block">{numberToWords(shownTotal)}</span>
            </div>
            <span className="font-heading text-2xl font-black text-foreground">{formatCurrency(shownTotal)}</span>
          </div>
          {showReturnMarks ? (
            <>
              <div className="flex justify-between text-xs font-semibold text-destructive">
                <span>
                  Less: returns <span className="font-normal text-muted-foreground">({returnNumbers})</span>
                </span>
                <span>−{formatCurrency(totalRefunded)}</span>
              </div>
              <div className="flex justify-between items-center rounded-xl border-2 border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3.5">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider block text-warning">Net Amount</span>
                  <span className="text-[10px] text-muted-foreground block">{numberToWords(netAfterReturns)}</span>
                </div>
                <span className="font-heading text-2xl font-black text-foreground">{formatCurrency(netAfterReturns)}</span>
              </div>
            </>
          ) : null}
          {!isCancelled && (amountDue > 0 || otherBillsDue > 0) ? (
            <div className="mt-2 space-y-1 rounded-xl border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3.5 text-sm">
              {amountDue > 0 ? (
                <div className="flex justify-between font-bold text-foreground">
                  <span>Balance due</span>
                  <span>{formatCurrency(amountDue)}</span>
                </div>
              ) : null}
              {otherBillsDue > 0 ? (
                <>
                  {amountDue > 0 ? (
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Other dues</span>
                      <span>{formatCurrency(otherBillsDue)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between font-semibold text-foreground">
                    <span>
                      Total outstanding <span className="text-[10px] font-normal text-muted-foreground">as on {asOnToday}</span>
                    </span>
                    <span>{formatCurrency(amountDue + otherBillsDue)}</span>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <PaymentQrCard store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={shownTotal} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={isCancelled} />

        {/* A4 Paper Note */}
        <div className="text-center py-2">
          <p className="text-xs text-muted-foreground">
            📄 Full printable A4 sheet layout available on desktop & print
          </p>
        </div>
      </div>

      {/* --- DESKTOP & PRINT VIEW (Full A4 Paper Document Sheet) --- */}
      <div className="hidden sm:block print:block min-h-dvh py-6 print:py-0 print:bg-white overflow-x-auto print:overflow-visible font-sans text-foreground selection:bg-primary/20">

        {/* Top Control Bar (Desktop) */}
        <div
          className="mx-auto mb-3 w-full max-w-[794px] rounded-xl border border-border bg-card px-4 py-3 text-card-foreground shadow-xs print:hidden print:w-full print:min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-3">
              <div className="min-w-0">
                <h1 className="font-heading text-lg font-bold leading-tight text-foreground">#{sale.sale_number}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {isCancelled ? (
                  <Badge variant="destructive">Cancelled</Badge>
                ) : amountDue > 0 ? (
                  <Badge variant="warning">Due {formatCurrency(amountDue)}</Badge>
                ) : (
                  <Badge variant="success">Paid · {isSplitPayment(sale) ? `${modeLabel("cash")} + ${modeLabel("upi")}` : modeLabel(sale.payment_mode)}</Badge>
                )}
                {editCount > 0 ? (
                  <Badge variant="outline" className="gap-1 border-border bg-muted/60 font-medium text-foreground">
                    <History className="size-3 text-primary" />
                    <span>{tEdit("history.edited")} ({editCount})</span>
                  </Badge>
                ) : null}
                {hasReturns ? (
                  <Badge variant="outline" className="gap-1 border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 font-medium text-warning">
                    <RotateCcw className="size-3 text-warning" />
                    <span>
                      {saleReturns?.length} {saleReturns?.length === 1 ? "Return" : "Returns"}
                    </span>
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-2 shadow-xs"
                render={<Link href={`/dashboard/sales/${sale.id}/invoice/receipt`} />}
              >
                <Receipt className="h-4 w-4 shrink-0" />
                <span>Thermal Receipt</span>
              </Button>
              <InvoiceShareDialog
                saleId={sale.id}
                billNo={sale.sale_number}
                customerName={customer?.name ?? "Cash Customer"}
                customerPhone={customer?.phone ?? null}
                total={sale.total}
                saleDateLabel={formatDate(sale.sale_date)}
                label="WhatsApp"
                size="sm"
              />
              {editCount > 0 ? <EditsDisplayToggle view={editsView} /> : null}
              <PaperSizeToggle paper={paper} />
              <PrintButton size="sm" />
            </div>
          </div>

          {canEdit || isCompleted || canEditPayment || canCancel || showReturnsToggle ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {editBillLink}
                {isCompleted ? (
                  <ReturnItemsDialog
                    saleId={sale.id}
                    returnsDisplay={returnsDisplay}
                    canChooseDisplay={canChooseReturnsDisplay}
                    items={returnableItems}
                    bill={returnBill}
                    hasCustomer={!!sale.customer_id}
                    size="sm"
                  />
                ) : null}
                {canEditPayment ? <EditPaymentButton saleId={sale.id} size="sm" /> : null}
                {canCancel ? (
                  <CancelBillButton saleId={sale.id} saleNumber={sale.sale_number} total={sale.total} size="sm" />
                ) : null}
              </div>
              {returnsToggle}
            </div>
          ) : null}
        </div>

        {/* Returns + edit history, one compact card (never printed) */}
        {hasReturns || editCount > 0 ? (
          <div className="mx-auto mb-3 w-full max-w-[794px] print:hidden">
            {invoiceNotices}
          </div>
        ) : null}

        {/* A4 Container — fixed 794px A4 width. id is the capture target for
            client-side PDF generation (invoice-share-dialog.tsx snapshots
            exactly this element out of an off-screen iframe). */}
        <FitSheet>
        <div id="invoice-print-sheet" style={{ width: "794px", minWidth: "794px" }} className={`${paper === "a5" ? "a5-print-sheet" : paper === "a5p" ? "a5p-print-sheet" : "a4-print-sheet invoice-a4-fill"}${printFlow ? " invoice-flow" : ""} mx-auto bg-white border border-gray-300 print:border-none shadow-xl print:shadow-none relative flex flex-col text-[12px] leading-snug`}>

        {/* Invoice Border Wrapper */}
        <div data-inv="body" className={`border-[1.5px] border-black m-2 print:m-0 flex flex-col h-full flex-1`}>
          {cancelledBanner ? <div className="p-2 border-b-[1.5px] border-black">{cancelledBanner}</div> : null}

          {/* --- TOP HEADER --- */}
          <div className="flex border-b-[1.5px] border-black">
            
            {/* Seller Info */}
            <div className="w-[55%] p-3 border-r-[1.5px] border-black flex flex-col justify-between">
              <div className="flex items-start gap-3">
                {store?.logo_image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={store.logo_image} alt="" className="h-14 max-w-[110px] shrink-0 object-contain" />
                ) : null}
                <div className="min-w-0">
                <h1 className="text-2xl font-bold text-blue-800 print:text-black uppercase tracking-wide">
                  {store?.name || "RxSync Pharmacy"}
                </h1>
                <div className="text-gray-800 print:text-black mt-2 text-xs uppercase leading-relaxed">
                  {store?.address && <p>{store.address}</p>}
                  {store?.phone && <p>Phone : <span className="font-medium">{store.phone}</span></p>}
                </div>
                </div>
              </div>
              <div className="mt-4 text-gray-900">
                <div className="font-bold text-sm">GSTIN : {store?.gstin || "URP"}</div>
                {store?.drug_license_no ? <div className="text-[11px] font-semibold mt-0.5">D.L. No. : {store.drug_license_no}</div> : null}
              </div>
            </div>

            {/* Buyer Info & Meta */}
            <div className="w-[45%] flex flex-col">
              {/* Buyer Details */}
              <div className="p-3 flex-1">
                <h2 className="font-bold text-gray-600 uppercase text-xs mb-1">Billed To</h2>
                <div className="uppercase font-semibold text-gray-900 text-sm">
                  {customer?.name || "Cash Customer"}
                </div>
                <div className="uppercase text-gray-700 mt-1">
                  {customer?.address && <p>{customer.address}</p>}
                  {customer?.phone && <p className="mt-1">Ph.No.: {customer.phone}</p>}
                  {customerGstin ? <p className="mt-1 font-semibold text-gray-900">GSTIN: {customerGstin}</p> : null}
                  {customer?.drug_license_no ? <p className="font-medium">D.L. No.: {customer.drug_license_no}</p> : null}
                  {customer?.fssai_number ? <p className="font-medium">FSSAI: {customer.fssai_number}</p> : null}
                  {supplyPlace ? <p className="font-medium">Place of Supply: {supplyPlace}</p> : null}
                  {sale.doctor_name && (
                    <p className="mt-1 font-medium text-gray-900">
                      Prescribed By: Dr. {sale.doctor_name}
                      {sale.doctor_reg_no ? ` (Reg: ${sale.doctor_reg_no})` : ""}
                    </p>
                  )}
                </div>
              </div>

              {/* Invoice Meta */}
              <div className="flex border-t-[1.5px] border-black bg-gray-50 print:bg-transparent">
                <div className="w-[130px] shrink-0 border-r-[1.5px] border-black flex items-center justify-center p-2">
                  <h2 className="text-xs font-bold tracking-widest uppercase text-gray-800 text-center leading-tight">
                    {invoiceTitle}
                  </h2>
                </div>
                <div className="flex-1 p-2 bg-white flex flex-col justify-center gap-1 text-[11.5px]">
                  <div className="flex justify-between items-center gap-1">
                    <span className="font-semibold text-gray-600">Invoice No:</span>
                    <span className="font-bold text-gray-900">{sale.sale_number}</span>
                  </div>
                  <div className="flex justify-between items-center gap-1">
                    <span className="font-semibold text-gray-600">Date:</span>
                    <span className="font-medium">{formatDate(sale.sale_date)}</span>
                  </div>
                  <div className="flex justify-between items-center gap-1">
                    <span className="font-semibold text-gray-600">Sales Man:</span>
                    <span className="uppercase font-medium">{salesmanName}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* --- ITEMS TABLE --- */}
          {/* We use a min-height here to stretch the invoice body out. */}
          {/* A5: no fixed 400px stretch; the sheet itself is one A5 page tall (globals.css .a5-print-sheet), and this
              body grows to fill it, so a short bill still fills the half sheet instead of its top third. */}
          <div data-inv="items" className={`flex-1 ${halfSheet ? "min-h-0" : "min-h-[400px]"} flex flex-col border-b-[1.5px] border-black relative z-0`}>
            {/* Watermark */}
            {store?.invoice_watermark === "none" ? null : store?.invoice_watermark === "logo" && store.logo_image ? (
              <div className="absolute inset-0 flex items-center justify-center -z-10 overflow-hidden pointer-events-none opacity-[0.05] print:opacity-[0.05]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={store.logo_image} alt="" className="max-h-[300px] max-w-[60%] object-contain grayscale" />
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center -z-10 overflow-hidden pointer-events-none opacity-[0.03] print:opacity-[0.03]">
                <span className="font-black uppercase rotate-[-35deg] tracking-widest whitespace-nowrap" style={{ fontSize: watermarkFontSize(store?.name || "RXSYNC") }}>
                  {store?.name || "RXSYNC"}
                </span>
              </div>
            )}

            {/* table-fixed: the columns keep these widths and a long product name wraps inside its own column, instead of
                pushing GST% / Amount past the bill's right border (cut off on paper). */}
            <table className="w-full table-fixed text-center border-collapse flex-1" style={{ minHeight: halfSheet ? undefined : "400px", height: "100%" }}>
              <thead className="bg-gray-100 print:bg-transparent font-semibold border-b-[1.5px] border-black text-[11px] text-gray-800 h-[30px]">
                <tr>
                  <th className="border-r border-black py-2 px-1 w-[30px]">Sn.</th>
                  <th className="border-r border-black py-2 px-1 w-[42px]">MFG</th>
                  <th className="border-r border-black py-2 px-1 w-[66px]">HSN</th>
                  <th className="border-r border-black py-2 px-2 text-left">PRODUCT NAME</th>
                  <th className="border-r border-black py-2 px-1 w-[36px]">Pack</th>
                  <th className="border-r border-black py-2 px-1 w-[34px]">Qty</th>
                  <th className="border-r border-black py-2 px-1 w-[32px]">Sch.</th>
                  <th className="border-r border-black py-2 px-1 w-[72px]">Batch</th>
                  <th className="border-r border-black py-2 px-1 w-[44px]">Exp.</th>
                  <th className="border-r border-black py-2 px-1 w-[56px]">MRP</th>
                  <th className="border-r border-black py-2 px-1 w-[56px]">RATE</th>
                  <th className="border-r border-black py-2 px-1 w-[36px]">Dis%</th>
                  <th className="border-r border-black py-2 px-1 w-[40px]">GST%</th>
                  <th className="py-2 px-2 w-[76px] text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="align-top">
                {cleanReturns && shownItems.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="py-3 text-center text-xs font-bold text-gray-700">
                      All items on this bill were returned.
                    </td>
                  </tr>
                ) : null}
                {shownItems.map((item, idx) => {
                  const mfg = item.medicines?.company?.substring(0, 4).toUpperCase() || "";
                  const expDate = item.medicine_batches?.expiry_date 
                    ? new Date(item.medicine_batches.expiry_date) 
                    : null;
                  const expStr = expDate ? `${(expDate.getMonth() + 1).toString().padStart(2, '0')}/${expDate.getFullYear().toString().slice(-2)}` : "";

                  return (
                    <tr key={item.id} className="h-[24px]">
                      <td className="border-r border-black py-1.5 px-1 text-gray-600">{idx + 1}.</td>
                      <td className="border-r border-black py-1.5 px-1 font-medium">{mfg}</td>
                      <td className="border-r border-black py-1.5 px-1 text-gray-600">{item.medicines?.hsn_code || ""}</td>
                      <td className="border-r border-black py-1.5 px-2 text-left font-bold text-gray-900 whitespace-normal break-words">
                        {item.medicines?.name}
                        {showReturnMarks && (returnedByItem.get(item.id) ?? 0) >= item.quantity + item.free_quantity ? (
                          <span className="ml-1 text-[9px] font-bold text-red-700">(RETURNED)</span>
                        ) : null}
                      </td>
                      <td className="border-r border-black py-1.5 px-1">{item.medicines?.pack_size || 1}</td>
                      <td className="border-r border-black py-1.5 px-1 font-semibold">
                        {shownQty(item)}
                        {showReturnMarks && returnedByItem.get(item.id) ? (
                          <div className="text-[9px] font-semibold leading-tight text-red-700">−{returnedByItem.get(item.id)} ret.</div>
                        ) : null}
                      </td>
                      <td className="border-r border-black py-1.5 px-1">{shownFree(item) > 0 ? shownFree(item) : ""}</td>
                      <td className="border-r border-black py-1.5 px-1 break-all">{item.medicine_batches?.batch_no || ""}</td>
                      <td className="border-r border-black py-1.5 px-1">{expStr}</td>
                      <td className="border-r border-black py-1.5 px-1 text-right">{item.mrp.toFixed(2)}</td>
                      <td className="border-r border-black py-1.5 px-1 text-right">{item.unit_price.toFixed(2)}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.discount_percent > 0 ? item.discount_percent.toFixed(2) : ""}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.gst_percent > 0 ? item.gst_percent.toFixed(2) : ""}</td>
                      <td className="py-1.5 px-2 text-right font-bold text-gray-900">
                        {shownLineAmount(item).toFixed(2)}
                        {showReturnMarks && refundByItem.get(item.id) ? (
                          <div className="text-[9px] font-semibold leading-tight text-red-700">−{(refundByItem.get(item.id) ?? 0).toFixed(2)}</div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                {/* Single stretching filler row that expands to touch the bottom border line */}
                <tr data-inv="filler" style={{ height: "100%" }}>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td>&nbsp;</td>
                </tr>
              </tbody>
            </table>
          </div>

          {showEditMarks ? (
            <div className="border-b-[1.5px] border-black p-2 text-[10px] leading-snug">
              <p className="mb-1 font-bold uppercase tracking-wide">{tEdit("history.printTitle")}</p>
              {billEdits.map((r) => (
                <div key={r.id} className="mb-1.5 last:mb-0">
                  <p className="font-semibold">
                    {tEdit("history.printEdit", { n: r.revision_no, date: formatIstDateTime(r.edited_at) })} · {r.reason}
                  </p>
                  <ul className="ml-3 list-disc">
                    {r.changes.map((c, i) => (
                      <li key={i}>{describeChange(c)}</li>
                    ))}
                  </ul>
                  <p className="text-gray-700">
                    {tEdit("history.printTotal", { from: formatCurrency(r.before_total), to: formatCurrency(r.after_total) })}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {/* Totals + terms + signature print as ONE block: on a long bill it moves whole to the next page instead of
              the grand total landing on one sheet and the signature on another. */}
          <div className="break-inside-avoid">
          {/* --- FOOTER TOTALS --- */}
          <div className="flex border-b-[1.5px] border-black bg-white">
            
            {/* GST Summary Table */}
            <div className="w-[65%] border-r-[1.5px] border-black flex flex-col justify-end">
              <table className="w-full text-center border-collapse text-[11px] whitespace-nowrap">
                <thead className="border-t border-black font-semibold bg-gray-50 print:bg-transparent text-gray-700">
                  <tr>
                    <th className="border-r border-black p-1.5 text-left w-24">CLASS</th>
                    <th className="border-r border-black p-1.5">TAXABLE VAL</th>
                    {isInterstate ? (
                      <th className="p-1.5">IGST</th>
                    ) : (
                      <>
                        <th className="border-r border-black p-1.5">CGST</th>
                        <th className="p-1.5">SGST</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="border-t border-black text-gray-800">
                  {gstSummary.map(row => (
                    <tr key={row.rate}>
                      <td className="border-r border-black p-1.5 text-left font-medium">GST {row.rate.toFixed(2)}%</td>
                      <td className="border-r border-black p-1.5 text-right">{row.taxableValue.toFixed(2)}</td>
                      {isInterstate ? (
                        <td className="p-1.5 text-right">{row.igst.toFixed(2)}</td>
                      ) : (
                        <>
                          <td className="border-r border-black p-1.5 text-right">{row.cgst.toFixed(2)}</td>
                          <td className="p-1.5 text-right">{row.sgst.toFixed(2)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                  {gstSummary.length === 0 && (
                    <tr>
                      <td className="border-r border-black p-1.5 text-left text-gray-400 italic">No Tax Applied</td>
                      <td className="border-r border-black p-1.5 text-right">0.00</td>
                      {isInterstate ? (
                        <td className="p-1.5 text-right">0.00</td>
                      ) : (
                        <>
                          <td className="border-r border-black p-1.5 text-right">0.00</td>
                          <td className="p-1.5 text-right">0.00</td>
                        </>
                      )}
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t border-black font-bold text-gray-900 bg-gray-50 print:bg-transparent">
                  <tr>
                    <td className="border-r border-black p-1.5 text-left">TOTAL</td>
                    <td className="border-r border-black p-1.5 text-right">
                      {gstSummary.reduce((acc, val) => acc + val.taxableValue, 0).toFixed(2)}
                    </td>
                    {isInterstate ? (
                      <td className="p-1.5 text-right">{gstSummary.reduce((acc, val) => acc + val.igst, 0).toFixed(2)}</td>
                    ) : (
                      <>
                        <td className="border-r border-black p-1.5 text-right">
                          {gstSummary.reduce((acc, val) => acc + val.cgst, 0).toFixed(2)}
                        </td>
                        <td className="p-1.5 text-right">
                          {gstSummary.reduce((acc, val) => acc + val.sgst, 0).toFixed(2)}
                        </td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Grand Totals */}
            <div className="w-[35%] bg-white">
              <table className="w-full border-collapse h-full text-xs whitespace-nowrap">
                <tbody>
                  {/* Taxable value + tax = grand total exactly. The discount is
                      already inside the taxable value, so it is shown as a
                      note, not as a row that looks like it is deducted again. */}
                  <tr>
                    <td className="p-1.5 pl-3 font-semibold text-gray-700">TAXABLE VALUE</td>
                    <td className="p-1.5 text-right pr-3 font-medium">{shownSubtotal.toFixed(2)}</td>
                  </tr>
                  {isInterstate ? (
                    <tr>
                      <td className="p-1.5 pl-3 font-semibold text-gray-700">IGST</td>
                      <td className="p-1.5 text-right pr-3 font-medium">{shownIgst.toFixed(2)}</td>
                    </tr>
                  ) : (
                    <>
                      <tr>
                        <td className="p-1.5 pl-3 font-semibold text-gray-700">CGST</td>
                        <td className="p-1.5 text-right pr-3 font-medium">{shownCgst.toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="p-1.5 pl-3 font-semibold text-gray-700">SGST</td>
                        <td className="p-1.5 text-right pr-3 font-medium">{shownSgst.toFixed(2)}</td>
                      </tr>
                    </>
                  )}
                  {/* Cash settled to the whole rupee: taxable + tax + round off = grand total. After a return the
                      total is rebuilt from the lines, so the round-off no longer applies. */}
                  {!cleanReturns && Number(sale.round_off ?? 0) !== 0 ? (
                    <tr>
                      <td className="p-1.5 pl-3 font-semibold text-gray-700">ROUND OFF</td>
                      <td className="p-1.5 text-right pr-3 font-medium">
                        {Number(sale.round_off) > 0 ? "+" : "−"}
                        {Math.abs(Number(sale.round_off)).toFixed(2)}
                      </td>
                    </tr>
                  ) : null}
                  <tr className="border-t-[1.5px] border-black text-sm bg-gray-50 print:bg-transparent">
                    <td className="p-2 pl-3 font-black text-gray-900 tracking-wide">GRAND TOTAL</td>
                    <td className="p-2 text-right pr-3 font-black text-gray-900">{shownTotal.toFixed(2)}</td>
                  </tr>
                  {showReturnMarks ? (
                    <>
                      <tr className="text-red-700">
                        <td className="p-1.5 pl-3 font-semibold">
                          LESS: RETURNS
                          <div className="text-[9px] font-normal text-gray-600 whitespace-normal">{returnNumbers}</div>
                        </td>
                        <td className="p-1.5 text-right pr-3 font-semibold align-top">−{totalRefunded.toFixed(2)}</td>
                      </tr>
                      <tr className="border-t-[1.5px] border-black text-sm bg-gray-50 print:bg-transparent">
                        <td className="p-2 pl-3 font-black text-gray-900 tracking-wide">NET AMOUNT</td>
                        <td className="p-2 text-right pr-3 font-black text-gray-900">{netAfterReturns.toFixed(2)}</td>
                      </tr>
                    </>
                  ) : null}
                  {/* Money still owed on this bill (udhaar / part payment), so the customer and owner see it on paper. */}
                  {!isCancelled && amountDue > 0 ? (
                    <>
                      <tr>
                        <td className="p-1.5 pl-3 font-semibold text-gray-700">RECEIVED</td>
                        <td className="p-1.5 text-right pr-3 font-medium">
                          {Math.max(0, (showReturnMarks ? netAfterReturns : shownTotal) - amountDue).toFixed(2)}
                        </td>
                      </tr>
                      <tr className="border-t-[1.5px] border-black text-sm">
                        <td className="p-2 pl-3 font-black text-gray-900 tracking-wide">BALANCE DUE</td>
                        <td className="p-2 text-right pr-3 font-black text-gray-900">{amountDue.toFixed(2)}</td>
                      </tr>
                    </>
                  ) : null}
                  {/* The customer's whole udhaar. With this bill unpaid: other bills + total. With it paid: one line. */}
                  {otherBillsDue > 0 ? (
                    <>
                      {amountDue > 0 ? (
                        <tr>
                          <td className="p-1.5 pl-3 font-semibold text-gray-700">OTHER DUES</td>
                          <td className="p-1.5 text-right pr-3 font-medium">{otherBillsDue.toFixed(2)}</td>
                        </tr>
                      ) : null}
                      <tr className={amountDue > 0 ? "" : "border-t-[1.5px] border-black"}>
                        <td className="p-1.5 pl-3 font-bold text-gray-900">
                          TOTAL OUTSTANDING
                          <div className="text-[9px] font-normal text-gray-600">as on {asOnToday}</div>
                        </td>
                        <td className="p-1.5 text-right pr-3 font-bold text-gray-900 align-top">
                          {(amountDue + otherBillsDue).toFixed(2)}
                        </td>
                      </tr>
                    </>
                  ) : null}
                  {shownDiscount > 0 ? (
                    <tr>
                      <td colSpan={2} className="px-3 pb-1.5 text-right text-[10px] text-gray-600">
                        Includes discount of {shownDiscount.toFixed(2)}
                      </td>
                    </tr>
                  ) : null}
                  {sale.payment_reference ? (
                    <tr>
                      <td colSpan={2} className="px-3 pb-1.5 text-right text-[10px] text-gray-600">
                        {String(paymentModeLabel(sale)).toUpperCase()} Ref: {sale.payment_reference}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {/* --- VERY BOTTOM INFO --- */}
          <div className="flex min-h-[100px] bg-white">
            
            {/* Terms & Bank */}
            <div className="w-[65%] border-r-[1.5px] border-black p-3 flex flex-col justify-between">
              <div>
                <span className="text-gray-600 print:text-black font-semibold mr-1">{showReturnMarks ? "Net Amount in Words:" : "Amount in Words:"}</span>
                <span className="font-bold text-gray-900 print:text-black">{numberToWords(hasReturns ? netAfterReturns : Number(sale.total))}</span>
              </div>
              <div className="flex gap-4 mt-4">
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[10px] text-gray-500 print:text-black uppercase tracking-wider mb-1">Terms & Conditions</h4>
                  <p className="text-[10px] leading-relaxed text-gray-700 print:text-black whitespace-pre-wrap">{termsText}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[10px] text-gray-500 print:text-black uppercase tracking-wider mb-1">Bank Details</h4>
                  <p className="text-[10px] leading-relaxed text-gray-700 print:text-black whitespace-pre-wrap font-medium">
                    {store?.bank_details || "No Bank Details Provided"}
                  </p>
                </div>
                <div className="w-[220px] shrink-0 empty:hidden">
                  <PaymentQr store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={shownTotal} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={isCancelled} variant="a4" />
                </div>
              </div>
            </div>
            
            {/* Signatures */}
            <div className="w-[35%] flex">
              <div className="w-1/2 border-r-[1px] border-gray-300 p-2 flex flex-col justify-end items-center text-[10px] text-gray-500 print:text-black font-medium">
                Receiver Signature
              </div>
              <div className="w-1/2 p-2 flex flex-col justify-between items-center text-[10px]">
                <div className="font-bold text-gray-800 print:text-black text-center uppercase">For {store?.name || "RXSYNC"}</div>
                <div className="h-12 w-24 flex items-end justify-center">
                  {store?.signature_image || store?.signature_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={(store.signature_image || store.signature_url) as string} alt="Signature" className="h-full w-full object-contain mix-blend-multiply opacity-90" />
                  ) : (
                    <span className="text-gray-400 print:text-gray-700 italic">Authorized Signatory</span>
                  )}
                </div>
              </div>
            </div>

          </div>
          </div>
          
        </div>
        
        {/* Absolute bottom footer */}
        <div className="text-center text-[10px] text-gray-500 print:text-gray-800 py-2 print:py-1">
          {footerText} <span className="mx-1">•</span> Generated securely by <span className="font-bold">RxSync</span>
        </div>

      </div>
        </FitSheet>
    </div>
    </>
  );
}

// Phone view: the owner can turn the screen to the customer to scan.
async function PaymentQrCard(props: { store: StorePaymentQr | null; amountDue: number; billNo: string; billTotal: number; paymentMode: string; billedAt: string; cancelled: boolean }) {
  const qr = await PaymentQr({ ...props, variant: "thermal" });
  if (!qr) return null;
  return <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">{qr}</div>;
}

// The watermark runs diagonally (-35deg) across the items area (~790 x 370px
// at its minimum height). A fixed size cut long store names off at both ends;
// size it so the whole name fits. Measured in the browser: the rotated
// height is about (0.46 x letters + 1.1) x font size; aim for 350px.
function watermarkFontSize(name: string) {
  return Math.max(16, Math.min(120, Math.floor(350 / (0.46 * name.length + 1.1))));
}
