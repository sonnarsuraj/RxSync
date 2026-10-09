import Link from "next/link";
import { FilePenLine, Receipt } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, numberToWords } from "@/lib/utils";
import { formatIstDateTime, getSaleEditBlock } from "@/lib/sale-edit";
import { PrintButton } from "./print-button";
import { ReturnItemsDialog } from "./return-items-dialog";
import { EditPaymentButton } from "./edit-payment-button";
import { CancelBillButton } from "./cancel-bill-button";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import { PaymentQr, type StorePaymentQr } from "@/components/payment-qr";
import { billAmountDue } from "@/lib/bill-due";
import { normalizeGstin, placeOfSupply } from "@/lib/gst-states";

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

export default async function InvoicePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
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
    .select("sale_item_id, quantity")
    .in("sale_item_id", items.map((item) => item.id));
  const returnedByItem = new Map<number, number>();
  for (const row of returnedRows ?? []) {
    returnedByItem.set(row.sale_item_id, (returnedByItem.get(row.sale_item_id) ?? 0) + row.quantity);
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
  const returnsPanel =
    saleReturns && saleReturns.length > 0 ? (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-gray-800 print:hidden">
        <p className="font-semibold">Returns against this bill</p>
        <ul className="mt-2 space-y-2">
          {saleReturns.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <Link href={`/dashboard/credit-notes/sale/${r.id}`} className="font-medium text-blue-700 underline">
                  {r.return_number}
                </Link>
                <span className="text-xs text-gray-600"> · {formatDate(r.return_date)}</span>
                <p className="text-xs text-gray-600">
                  {r.sale_return_items
                    .map((ri) => `${itemNameById.get(ri.sale_item_id) ?? "Item"} × ${ri.quantity}`)
                    .join(", ")}
                </p>
              </div>
              <span className="shrink-0 font-semibold">-{formatCurrency(Number(r.total_refund))}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between border-t border-amber-300 pt-2 font-semibold">
          <span>Net after returns</span>
          <span>{formatCurrency(Number(sale.total) - totalRefunded)}</span>
        </div>
      </div>
    ) : null;
  // Refund preview inputs for Return Items (returnRefundPreview mirrors
  // create_sale_return's formula exactly, in paise).
  const returnBill = {
    total: Number(sale.total),
    discountAmount: Number(sale.discount_amount),
    isOldEra: new Date(sale.sale_date) < new Date("2026-07-16T00:00:00Z"),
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

  // Cancel is owner/pharmacist-only (cancel_sale enforces the same) and only
  // for a bill with no returns yet — a partly-returned bill keeps using
  // Return Items for the rest, see the migration's rationale.
  const amountDue = await billAmountDue(supabase, sale);

  const profile = await getCurrentProfile();
  const isCompleted = sale.status === "completed";
  const isCancelled = sale.status === "cancelled";
  const canCancel =
    isCompleted &&
    returnedByItem.size === 0 &&
    !!profile &&
    ["owner", "pharmacist", "platform_admin"].includes(profile.role);
  const cancelledBanner = isCancelled ? (
    <div className="rounded-md border-2 border-red-600 bg-red-50 px-4 py-2 text-center text-red-700">
      <p className="text-base font-bold uppercase tracking-widest">Cancelled</p>
      <p className="text-xs">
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
  const customerLabel = (id?: number | null) =>
    id == null ? tEdit("history.walkIn") : (customerNameById.get(Number(id)) ?? "—");
  const editorName = new Map((editors ?? []).map((p) => [p.id as string, (p.full_name as string | null)?.trim() || "—"]));

  const describeChange = (c: SaleRevisionChange) => {
    const extras = (free: number | null, disc: number | null) =>
      [
        free ? tEdit("history.freeSuffix", { free }) : null,
        disc ? tEdit("history.discSuffix", { disc }) : null,
      ]
        .filter(Boolean)
        .join(", ");
    const withExtras = (qty: number | null, free: number | null, disc: number | null) => {
      const extra = extras(free, disc);
      return extra ? `${qty} (${extra})` : String(qty);
    };
    if (c.old_qty === null) {
      return tEdit("history.lineAdded", { name: c.medicine_name, qty: withExtras(c.new_qty, c.new_free, c.new_disc) });
    }
    if (c.new_qty === null) {
      return tEdit("history.lineRemoved", { name: c.medicine_name, qty: withExtras(c.old_qty, c.old_free, c.old_disc) });
    }
    return tEdit("history.lineChanged", {
      name: c.medicine_name,
      from: withExtras(c.old_qty, c.old_free, c.old_disc),
      to: withExtras(c.new_qty, c.new_free, c.new_disc),
    });
  };

  const editBillLink = canEdit ? (
    <Link
      href={`/dashboard/sales/${sale.id}/edit`}
      className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow transition-colors hover:bg-neutral-50"
    >
      <FilePenLine className="h-4 w-4 shrink-0" /> {tEdit("editBill")}
    </Link>
  ) : null;

  const editHistoryPanel =
    revisions && revisions.length > 0 ? (
      <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-sm text-gray-800 print:hidden">
        <p className="font-semibold">{tEdit("history.title")}</p>
        <p className="text-xs text-gray-600">
          {tEdit("history.editedTimes", {
            count: editCount,
            date: sale.last_edited_at ? formatIstDateTime(sale.last_edited_at) : "—",
          })}
        </p>
        <ul className="mt-3 space-y-3">
          {revisions.map((r) => (
            <li key={r.id} className="border-t border-sky-200 pt-2 first:border-t-0 first:pt-0">
              <p className="font-medium">
                {tEdit("history.revision", { no: r.revision_no })}
                <span className="font-normal text-gray-600">
                  {" "}
                  · {formatIstDateTime(r.edited_at)} · {tEdit("history.by", { name: editorName.get(r.edited_by ?? "") ?? "—" })}
                </span>
              </p>
              <p className="text-xs italic text-gray-700">“{r.reason}”</p>
              <p className="text-xs text-gray-700">
                {tEdit("history.totalChange", { from: formatCurrency(Number(r.before_total)), to: formatCurrency(Number(r.after_total)) })}
                {Number(r.before_amount_paid) !== Number(r.after_amount_paid)
                  ? ` · ${tEdit("history.paidChange", {
                      from: formatCurrency(Number(r.before_amount_paid)),
                      to: formatCurrency(Number(r.after_amount_paid)),
                    })}`
                  : ""}
              </p>
              {r.before_snapshot?.kind === "payment" ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-gray-700">
                  {r.before_snapshot.payment_mode !== r.before_snapshot.after?.payment_mode ? (
                    <li>
                      {tEdit("history.modeChange", {
                        from: modeLabel(r.before_snapshot.payment_mode),
                        to: modeLabel(r.before_snapshot.after?.payment_mode),
                      })}
                    </li>
                  ) : null}
                  {(r.before_snapshot.customer_id ?? null) !== (r.before_snapshot.after?.customer_id ?? null) ? (
                    <li>
                      {tEdit("history.customerChange", {
                        from: customerLabel(r.before_snapshot.customer_id),
                        to: customerLabel(r.before_snapshot.after?.customer_id),
                      })}
                    </li>
                  ) : null}
                </ul>
              ) : null}
              {r.changes.length > 0 ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-gray-700">
                  {r.changes.map((c, i) => (
                    <li key={i}>{describeChange(c)}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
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
  const PRICING_FORMULA_CUTOVER = new Date("2026-07-16T00:00:00Z");
  const isOldEra = new Date(sale.sale_date) < PRICING_FORMULA_CUTOVER;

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

  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const item of items) {
    const rate = item.gst_percent || 0;
    const inclusive = lineNetInclusive(item) * (1 - discountRatio);
    const taxable = lineTaxable(item) * (1 - discountRatio);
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
    settle("taxableValue", Number(sale.subtotal));
    settle("cgst", storedCgst);
    settle("sgst", storedSgst);
    settle("igst", storedIgst);
  }
  const customerGstin = normalizeGstin(customer?.gst_number);
  const supplyPlace = customerGstin ? placeOfSupply(customerGstin) : null;

  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
        }
      `}} />
      {/* --- MOBILE VIEW (Native card layout for smartphones < sm) --- */}
      <div className="block sm:hidden print:hidden p-4 space-y-4 bg-gray-50 min-h-screen text-neutral-900">
        {/* Top Control Bar */}
        <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{invoiceTitle}</span>
              <h1 className="text-xl font-bold text-gray-900">#{sale.sale_number}</h1>
              <p className="text-xs text-muted-foreground">{formatDate(sale.sale_date)}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 text-right">
              {isCancelled ? (
                <span className="text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                  Cancelled
                </span>
              ) : amountDue > 0 ? (
                <span className="text-xs font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  Due {formatCurrency(amountDue)}
                </span>
              ) : (
                <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Paid
                </span>
              )}
              <span className="max-w-[9rem] truncate text-xs text-muted-foreground">{salesmanName}</span>
            </div>
          </div>
          {/* Two equal columns so every action stays on screen at phone width. */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-100 [&>*]:h-10 [&>*]:w-full [&>*]:min-w-0 [&>*]:justify-center [&>*]:px-2">
            <PrintButton />
            <InvoiceShareDialog
              saleId={sale.id}
              billNo={sale.sale_number}
              customerName={customer?.name ?? "Cash Customer"}
              customerPhone={customer?.phone ?? null}
              total={sale.total}
              saleDateLabel={formatDate(sale.sale_date)}
              label="Share"
            />
            <Link
              href={`/dashboard/sales/${sale.id}/invoice/receipt`}
              className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Receipt className="h-4 w-4 shrink-0" /> Thermal Receipt
            </Link>
            {canEditPayment ? <EditPaymentButton saleId={sale.id} /> : null}
            {editBillLink}
            {isCompleted ? <ReturnItemsDialog saleId={sale.id} items={returnableItems} bill={returnBill} hasCustomer={!!sale.customer_id} /> : null}
            {canCancel ? <CancelBillButton saleId={sale.id} saleNumber={sale.sale_number} total={sale.total} /> : null}
          </div>
        </div>

        {cancelledBanner}
        {editHistoryPanel}
        {returnsPanel}

        {/* Store & Customer Info */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Store</p>
              <p className="font-bold text-base text-blue-800">{store?.name || "RxSync Pharmacy"}</p>
              {store?.phone && <p className="text-xs text-gray-600">Ph: {store.phone}</p>}
              <p className="text-xs font-medium text-gray-700 mt-0.5">GSTIN: {store?.gstin || "URP"}</p>
              {store?.drug_license_no ? <p className="text-xs text-gray-600">D.L.: {store.drug_license_no}</p> : null}
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Billed To</p>
              <p className="font-bold text-base text-gray-900">{customer?.name || "Cash Customer"}</p>
              {customer?.phone && <p className="text-xs text-gray-600">Ph: {customer.phone}</p>}
              {customerGstin ? <p className="text-xs text-gray-700 font-medium">GSTIN: {customerGstin}</p> : null}
              {sale.doctor_name ? (
                <p className="text-xs text-gray-700 font-medium mt-1">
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
          {items.map((item, idx) => {
            const mfg = item.medicines?.company?.substring(0, 8).toUpperCase() || "";
            const expDate = item.medicine_batches?.expiry_date 
              ? new Date(item.medicine_batches.expiry_date) 
              : null;
            const expStr = expDate ? `${(expDate.getMonth() + 1).toString().padStart(2, '0')}/${expDate.getFullYear().toString().slice(-2)}` : "—";
            const lineAmt = lineNetInclusive(item);

            return (
              <div key={item.id} className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-gray-900 leading-snug">
                      {idx + 1}. {item.medicines?.name}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                      {mfg && <span className="font-medium text-gray-700">{mfg}</span>}
                      {item.medicines?.hsn_code && <span>HSN: {item.medicines.hsn_code}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-base text-gray-900">{formatCurrency(lineAmt)}</p>
                    <p className="text-[10px] text-muted-foreground">GST {item.gst_percent}%</p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-gray-100 text-xs text-center bg-gray-50/80 p-2 rounded-lg">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Qty</span>
                    <span className="font-bold text-gray-800">{item.quantity}</span>
                    {item.free_quantity > 0 && <span className="text-[10px] text-emerald-600 block">+{item.free_quantity} free</span>}
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Rate</span>
                    <span className="font-medium text-gray-800">₹{item.unit_price.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Batch</span>
                    <span className="font-medium text-gray-800 truncate block">{item.medicine_batches?.batch_no || "—"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Exp</span>
                    <span className="font-medium text-gray-800">{expStr}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Totals Summary Card */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex justify-between text-xs text-gray-600">
            <span>Taxable value</span>
            <span>{formatCurrency(sale.subtotal)}</span>
          </div>
          {sale.discount_amount > 0 && (
            <div className="flex justify-between text-xs text-emerald-700 font-medium">
              <span>Discount</span>
              <span>-{formatCurrency(sale.discount_amount)}</span>
            </div>
          )}
          {isInterstate ? (
            <div className="flex justify-between text-xs text-gray-600">
              <span>IGST</span>
              <span>{formatCurrency(storedIgst)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between text-xs text-gray-600">
                <span>CGST</span>
                <span>{formatCurrency(sale.cgst_amount)}</span>
              </div>
              <div className="flex justify-between text-xs text-gray-600">
                <span>SGST</span>
                <span>{formatCurrency(sale.sgst_amount)}</span>
              </div>
            </>
          )}

          <div className="pt-2 border-t border-gray-200 flex justify-between items-center bg-gray-900 text-white p-3 rounded-lg mt-2">
            <div>
              <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider block">Grand Total</span>
              <span className="text-[10px] text-gray-400 block">{numberToWords(sale.total)}</span>
            </div>
            <span className="text-2xl font-black">{formatCurrency(sale.total)}</span>
          </div>
        </div>

        <PaymentQrCard store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={Number(sale.total)} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={isCancelled} />

        {/* A4 Paper Note */}
        <div className="text-center py-2">
          <p className="text-xs text-muted-foreground">
            📄 Full printable A4 sheet layout available on desktop & print
          </p>
        </div>
      </div>

      {/* --- DESKTOP & PRINT VIEW (Full A4 Paper Document Sheet) --- */}
      <div className="hidden sm:block min-h-screen bg-gray-100 py-12 print:py-0 print:bg-white overflow-x-auto print:overflow-visible font-sans text-neutral-900 selection:bg-blue-100">

        {/* Top Control Bar (Desktop) */}
        <div style={{ width: "794px", minWidth: "794px" }} className="mx-auto mb-3 flex items-center justify-between gap-2 print:hidden print:w-full print:min-w-0">
          {editCount > 0 ? (
            <span className="rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
              {tEdit("history.edited")}
            </span>
          ) : null}
          <div className="flex items-center gap-2 ml-auto">
            {editBillLink}
            {isCompleted ? <ReturnItemsDialog saleId={sale.id} items={returnableItems} bill={returnBill} hasCustomer={!!sale.customer_id} /> : null}
            {canCancel ? <CancelBillButton saleId={sale.id} saleNumber={sale.sale_number} total={sale.total} /> : null}
            {canEditPayment ? <EditPaymentButton saleId={sale.id} /> : null}
            <InvoiceShareDialog
              saleId={sale.id}
              billNo={sale.sale_number}
              customerName={customer?.name ?? "Cash Customer"}
              customerPhone={customer?.phone ?? null}
              total={sale.total}
              saleDateLabel={formatDate(sale.sale_date)}
            />
            <PrintButton />
            <Link
              href={`/dashboard/sales/${sale.id}/invoice/receipt`}
              className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Receipt className="h-4 w-4" /> Thermal Receipt
            </Link>
          </div>
        </div>

        {editHistoryPanel || returnsPanel ? (
          <div style={{ width: "794px", minWidth: "794px" }} className="mx-auto mb-3 space-y-3 print:hidden">
            {editHistoryPanel}
            {returnsPanel}
          </div>
        ) : null}

        {/* A4 Container — fixed 794px A4 width. id is the capture target for
            client-side PDF generation (invoice-share-dialog.tsx snapshots
            exactly this element out of an off-screen iframe). */}
        <div id="invoice-print-sheet" style={{ width: "794px", minWidth: "794px" }} className="a4-print-sheet mx-auto bg-white border border-gray-300 print:border-none shadow-xl print:shadow-none relative flex flex-col text-[12px] leading-snug">

        {/* Invoice Border Wrapper */}
        <div className="border-[1.5px] border-black m-2 print:m-0 flex flex-col h-full">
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
          <div className="flex-1 min-h-[400px] flex flex-col border-b-[1.5px] border-black relative z-0">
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

            <table className="w-full text-center border-collapse flex-1" style={{ minHeight: "400px", height: "100%" }}>
              <thead className="bg-gray-100 print:bg-transparent font-semibold border-b-[1.5px] border-black text-[11px] text-gray-800 h-[30px]">
                <tr>
                  <th className="border-r border-black py-2 px-1 w-[36px]">Sn.</th>
                  <th className="border-r border-black py-2 px-1 w-[50px]">MFG</th>
                  <th className="border-r border-black py-2 px-1 w-[55px]">HSN</th>
                  <th className="border-r border-black py-2 px-2 text-left">PRODUCT NAME</th>
                  <th className="border-r border-black py-2 px-1 w-[42px]">Pack</th>
                  <th className="border-r border-black py-2 px-1 w-[40px]">Qty</th>
                  <th className="border-r border-black py-2 px-1 w-[40px]">Sch.</th>
                  <th className="border-r border-black py-2 px-1 w-[70px]">Batch</th>
                  <th className="border-r border-black py-2 px-1 w-[52px]">Exp.</th>
                  <th className="border-r border-black py-2 px-1 w-[62px]">MRP</th>
                  <th className="border-r border-black py-2 px-1 w-[62px]">RATE</th>
                  <th className="border-r border-black py-2 px-1 w-[45px]">Dis%</th>
                  <th className="border-r border-black py-2 px-1 w-[45px]">GST%</th>
                  <th className="py-2 px-2 w-[80px] text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="align-top">
                {items.map((item, idx) => {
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
                      <td className="border-r border-black py-1.5 px-2 text-left font-bold text-gray-900 truncate">
                        {item.medicines?.name}
                      </td>
                      <td className="border-r border-black py-1.5 px-1">{item.medicines?.pack_size || 1}</td>
                      <td className="border-r border-black py-1.5 px-1 font-semibold">{item.quantity}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.free_quantity > 0 ? item.free_quantity : ""}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.medicine_batches?.batch_no || ""}</td>
                      <td className="border-r border-black py-1.5 px-1">{expStr}</td>
                      <td className="border-r border-black py-1.5 px-1 text-right">{item.mrp.toFixed(2)}</td>
                      <td className="border-r border-black py-1.5 px-1 text-right">{item.unit_price.toFixed(2)}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.discount_percent > 0 ? item.discount_percent.toFixed(2) : ""}</td>
                      <td className="border-r border-black py-1.5 px-1">{item.gst_percent > 0 ? item.gst_percent.toFixed(2) : ""}</td>
                      <td className="py-1.5 px-2 text-right font-bold text-gray-900">{lineNetInclusive(item).toFixed(2)}</td>
                    </tr>
                  );
                })}
                {/* Single stretching filler row that expands to touch the bottom border line */}
                <tr style={{ height: "100%" }}>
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
                    <td className="p-1.5 text-right pr-3 font-medium">{Number(sale.subtotal).toFixed(2)}</td>
                  </tr>
                  {isInterstate ? (
                    <tr>
                      <td className="p-1.5 pl-3 font-semibold text-gray-700">IGST</td>
                      <td className="p-1.5 text-right pr-3 font-medium">{storedIgst.toFixed(2)}</td>
                    </tr>
                  ) : (
                    <>
                      <tr>
                        <td className="p-1.5 pl-3 font-semibold text-gray-700">CGST</td>
                        <td className="p-1.5 text-right pr-3 font-medium">{storedCgst.toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="p-1.5 pl-3 font-semibold text-gray-700">SGST</td>
                        <td className="p-1.5 text-right pr-3 font-medium">{storedSgst.toFixed(2)}</td>
                      </tr>
                    </>
                  )}
                  <tr className="border-t-[1.5px] border-black text-sm bg-gray-50 print:bg-transparent">
                    <td className="p-2 pl-3 font-black text-gray-900 tracking-wide">GRAND TOTAL</td>
                    <td className="p-2 text-right pr-3 font-black text-gray-900">{Number(sale.total).toFixed(2)}</td>
                  </tr>
                  {Number(sale.discount_amount) > 0 ? (
                    <tr>
                      <td colSpan={2} className="px-3 pb-1.5 text-right text-[10px] text-gray-600">
                        Includes discount of {Number(sale.discount_amount).toFixed(2)}
                      </td>
                    </tr>
                  ) : null}
                  {sale.payment_reference ? (
                    <tr>
                      <td colSpan={2} className="px-3 pb-1.5 text-right text-[10px] text-gray-600">
                        {String(sale.payment_mode).toUpperCase()} Ref: {sale.payment_reference}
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
                <span className="text-gray-600 font-semibold mr-1">Amount in Words:</span>
                <span className="font-bold text-gray-900">{numberToWords(sale.total)}</span>
              </div>
              <div className="flex gap-4 mt-4">
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[10px] text-gray-500 uppercase tracking-wider mb-1">Terms & Conditions</h4>
                  <p className="text-[10px] leading-relaxed text-gray-700 whitespace-pre-wrap">{termsText}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[10px] text-gray-500 uppercase tracking-wider mb-1">Bank Details</h4>
                  <p className="text-[10px] leading-relaxed text-gray-700 whitespace-pre-wrap font-medium">
                    {store?.bank_details || "No Bank Details Provided"}
                  </p>
                </div>
                <div className="w-[220px] shrink-0 empty:hidden">
                  <PaymentQr store={store} amountDue={amountDue} billNo={sale.sale_number} billTotal={Number(sale.total)} paymentMode={sale.payment_mode} billedAt={sale.sale_date} cancelled={isCancelled} variant="a4" />
                </div>
              </div>
            </div>
            
            {/* Signatures */}
            <div className="w-[35%] flex">
              <div className="w-1/2 border-r-[1px] border-gray-300 p-2 flex flex-col justify-end items-center text-[10px] text-gray-500 font-medium">
                Receiver Signature
              </div>
              <div className="w-1/2 p-2 flex flex-col justify-between items-center text-[10px]">
                <div className="font-bold text-gray-800 text-center uppercase">For {store?.name || "RXSYNC"}</div>
                <div className="h-12 w-24 flex items-end justify-center">
                  {store?.signature_image || store?.signature_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={(store.signature_image || store.signature_url) as string} alt="Signature" className="h-full w-full object-contain mix-blend-multiply opacity-90" />
                  ) : (
                    <span className="text-gray-400 italic">Authorized Signatory</span>
                  )}
                </div>
              </div>
            </div>

          </div>
          
        </div>
        
        {/* Absolute bottom footer */}
        <div className="text-center text-[10px] text-gray-500 py-2 print:py-1">
          {footerText} <span className="mx-1">•</span> Generated securely by <span className="font-bold">RxSync</span>
        </div>

      </div>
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
