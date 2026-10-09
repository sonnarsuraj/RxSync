import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, numberToWords } from "@/lib/utils";
import {
  getIndianFinancialYearPeriod,
  formatVoucherDate,
  formatVoucherTime,
  getDayName,
  formatVoucherNumber,
} from "@/lib/receipt-utils";
import { ReceiptPrintActions } from "./print-button";

type Customer = {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  area: string | null;
};

type Store = {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  signature_url: string | null;
};

type CreditTransaction = {
  id: number;
  customer_id: number;
  store_id: number;
  type: string;
  amount: number;
  note: string | null;
  created_at: string;
  sale_id: number | null;
};

export default async function ReceiptVoucherPage(props: {
  params: Promise<{ id: string; txId: string }>;
}) {
  const params = await props.params;
  const customerId = parseInt(params.id, 10);
  const txId = parseInt(params.txId, 10);

  if (isNaN(customerId) || isNaN(txId)) return notFound();

  const supabase = await createClient();

  // 1. Fetch current transaction and customer
  const [{ data: customer }, { data: targetTx }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, address, area")
      .eq("id", customerId)
      .single(),
    supabase
      .from("customer_credit_transactions")
      .select("id, customer_id, store_id, type, amount, note, created_at, sale_id")
      .eq("id", txId)
      .eq("customer_id", customerId)
      .single(),
  ]);

  if (!customer || !targetTx) return notFound();

  // 2. Fetch store information
  const { data: store } = await supabase
    .from("stores")
    .select("id, name, phone, address, gstin, signature_url")
    .eq("id", targetTx.store_id)
    .single();

  const currentStore = store as unknown as Store | null;
  const currentCustomer = customer as unknown as Customer;
  const tx = targetTx as unknown as CreditTransaction;

  // 3. Compute running balance up to this transaction
  const { data: allTransactions } = await supabase
    .from("customer_credit_transactions")
    .select("id, type, amount, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  let cumulativeBalance = 0;
  let previousBalance = 0;
  let balanceAfter = 0;

  for (const t of allTransactions ?? []) {
    if (t.id === tx.id) {
      previousBalance = cumulativeBalance;
      cumulativeBalance += t.amount;
      balanceAfter = cumulativeBalance;
      break;
    }
    cumulativeBalance += t.amount;
  }

  const receivedAmount = Math.abs(tx.amount);
  const voucherNo = formatVoucherNumber(tx.id, tx.created_at);
  const voucherDate = formatVoucherDate(tx.created_at);
  const voucherTime = formatVoucherTime(tx.created_at);
  const voucherDay = getDayName(tx.created_at);
  const fyPeriod = getIndianFinancialYearPeriod(tx.created_at);
  const amountWords = numberToWords(receivedAmount);

  return (
    <div className="min-h-screen bg-muted/40 p-4 sm:p-8 print:bg-white print:p-0">
      {/* Action Toolbar (Hidden in Print) */}
      <div className="mx-auto mb-6 flex max-w-3xl items-center justify-between">
        <ReceiptPrintActions
          customerId={currentCustomer.id}
          customerName={currentCustomer.name}
          customerPhone={currentCustomer.phone}
          voucherNo={voucherNo}
          date={voucherDate}
          amount={receivedAmount}
          balanceAfter={balanceAfter}
        />
      </div>

      {/* Printable Receipt Voucher Sheet */}
      <div
        id="receipt-print-sheet"
        className="mx-auto max-w-3xl rounded-lg border border-border bg-card p-6 shadow-sm print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none font-sans text-foreground"
      >
        <div className="border-2 border-primary/40 rounded-md overflow-hidden bg-background">
          {/* Top Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 bg-primary/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-primary border-b border-primary/30">
            <span>VOUCHER ENTRY &bull; जमा पावती (RECEIPT)</span>
            <span>
              {voucherDate} | {voucherDay.slice(0, 3)} | {voucherTime}
            </span>
          </div>

          {/* Company / Store Header */}
          <div className="border-b border-primary/30 px-6 py-4 text-center bg-card">
            <h1 className="font-heading text-2xl font-bold uppercase tracking-tight text-primary">
              {currentStore?.name || "Medical Store"}
            </h1>
            {currentStore?.address ? (
              <p className="mt-1 text-xs text-muted-foreground font-medium uppercase">
                {currentStore.address}
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground font-mono">
              {currentStore?.phone ? <span>Phone: {currentStore.phone}</span> : null}
              {currentStore?.gstin ? <span>GSTIN: {currentStore.gstin}</span> : null}
              <span className="font-bold text-foreground">Period : {fyPeriod}</span>
            </div>
          </div>

          {/* Voucher Metadata Bar */}
          <div className="grid grid-cols-2 gap-3 border-b border-primary/30 bg-muted/20 px-4 sm:px-6 py-3 text-xs sm:text-sm">
            <div className="space-y-1">
              <p>
                <span className="font-semibold text-muted-foreground">Voucher Type : </span>
                <span className="font-bold text-primary uppercase">Receipt (जमा पावती)</span>
              </p>
              <p>
                <span className="font-semibold text-muted-foreground">Voucher No. &nbsp;: </span>
                <span className="font-mono font-bold text-foreground">{voucherNo}</span>
              </p>
            </div>
            <div className="space-y-1 text-right">
              <p>
                <span className="font-semibold text-muted-foreground">Date : </span>
                <span className="font-mono font-bold text-foreground">{voucherDate}</span>
              </p>
              <p>
                <span className="font-semibold text-muted-foreground">Day &nbsp;: </span>
                <span className="font-medium text-foreground">{voucherDay}</span>
              </p>
            </div>
          </div>

          {/* Phones: the four-column ledger is wider than the screen and hid the
              received amount behind a sideways scroll, so show the same figures
              stacked. Print and the shared PDF (900px capture) use the table. */}
          <div className="divide-y divide-border/60 text-sm sm:hidden print:hidden">
            <div className="px-4 py-3">
              <p className="font-bold text-base text-foreground">{currentCustomer.name}</p>
              {currentCustomer.phone ? <p className="text-xs text-muted-foreground mt-0.5">Mob: {currentCustomer.phone}</p> : null}
              {currentCustomer.address ? <p className="text-xs text-muted-foreground">{currentCustomer.address}</p> : null}
              {currentCustomer.area ? <p className="text-xs text-muted-foreground">Area: {currentCustomer.area}</p> : null}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="text-muted-foreground">Old Balance</span>
              <span className="font-mono font-medium">{formatCurrency(previousBalance)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 bg-emerald-50/50 px-4 py-2.5 dark:bg-emerald-950/20">
              <span className="font-semibold text-primary">Received (जमा)</span>
              <span className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(receivedAmount)}</span>
            </div>
            <div className="flex items-start justify-between gap-3 px-4 py-2.5">
              <span className="text-muted-foreground">Closing Balance</span>
              <span className="text-right font-mono font-bold">
                <span className={balanceAfter > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}>
                  {formatCurrency(balanceAfter)}
                </span>
                <span className="block font-sans text-[10px] font-normal text-muted-foreground">
                  {balanceAfter > 0 ? "(Remaining Due)" : balanceAfter < 0 ? "(Advance Balance)" : "(Fully Cleared)"}
                </span>
              </span>
            </div>
            <p className="px-4 py-2.5 text-xs">
              <span className="font-semibold text-muted-foreground">Amount in words: </span>
              <span className="italic font-medium text-foreground capitalize">{amountWords}</span>
            </p>
          </div>

          {/* Main Ledger Table */}
          <div className="hidden overflow-x-auto sm:block print:block">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-muted/40 border-b border-primary/20 text-muted-foreground uppercase text-[11px] font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Particulars / Account Description</th>
                  <th className="py-2.5 px-4 text-right">Old Balance</th>
                  <th className="py-2.5 px-4 text-right">Debit (नावे)</th>
                  <th className="py-2.5 px-4 text-right text-primary">Credit / Recd (जमा)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {/* Account row */}
                <tr className="align-top">
                  <td className="py-4 px-4">
                    <p className="font-bold text-base text-foreground">{currentCustomer.name}</p>
                    {currentCustomer.phone ? (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Mob: {currentCustomer.phone}
                      </p>
                    ) : null}
                    {currentCustomer.address ? (
                      <p className="text-xs text-muted-foreground">{currentCustomer.address}</p>
                    ) : null}
                    {currentCustomer.area ? (
                      <p className="text-xs text-muted-foreground">Area: {currentCustomer.area}</p>
                    ) : null}
                  </td>
                  <td className="py-4 px-4 text-right font-mono font-medium text-foreground">
                    {formatCurrency(previousBalance)}
                  </td>
                  <td className="py-4 px-4 text-right font-mono text-muted-foreground">—</td>
                  <td className="py-4 px-4 text-right font-mono font-bold text-base text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20">
                    {formatCurrency(receivedAmount)}
                  </td>
                </tr>

                {/* Amount in words & Balance row */}
                <tr className="bg-muted/10 font-medium">
                  <td colSpan={2} className="py-3 px-4 text-xs">
                    <span className="font-semibold text-muted-foreground">Amount in words: </span>
                    <span className="italic font-medium text-foreground capitalize">
                      {amountWords}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-xs text-muted-foreground uppercase">
                    Closing Balance:
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-sm">
                    <span
                      className={
                        balanceAfter > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }
                    >
                      {formatCurrency(balanceAfter)}
                    </span>
                    <span className="block text-[10px] text-muted-foreground font-normal">
                      {balanceAfter > 0
                        ? "(Remaining Due)"
                        : balanceAfter < 0
                          ? "(Advance Balance)"
                          : "(Fully Cleared)"}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Narration Section */}
          <div className="border-t border-primary/30 bg-card px-4 py-3 text-xs sm:text-sm">
            <p className="flex items-baseline gap-2">
              <span className="font-bold text-muted-foreground shrink-0 uppercase tracking-wide">
                Narration :
              </span>
              <span className="font-medium text-foreground">
                {tx.note?.trim()
                  ? tx.note
                  : `Amount received of ${formatCurrency(receivedAmount)} towards Udhaar / credit settlement.`}
              </span>
            </p>
          </div>

          {/* Signatures & Footer */}
          <div className="border-t border-primary/30 px-4 sm:px-6 py-6 bg-muted/10 grid grid-cols-2 gap-4 sm:gap-8 items-end text-xs [&>*]:min-w-0">
            <div className="space-y-12">
              <div className="h-8 border-b border-dashed border-border w-full max-w-48"></div>
              <p className="font-semibold text-muted-foreground uppercase text-[11px]">
                Customer&apos;s Signature
              </p>
            </div>
            <div className="space-y-12 text-right">
              <div className="h-8 border-b border-dashed border-border w-full max-w-48 ml-auto"></div>
              <div>
                <p className="font-bold text-foreground uppercase">
                  For {currentStore?.name || "Medical Store"}
                </p>
                <p className="text-[11px] text-muted-foreground uppercase font-medium">
                  Authorized Signatory
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Print Footer Notice */}
        <div className="mt-3 text-center text-[10px] text-muted-foreground">
          Computer generated Receipt Voucher &bull; RxSync Pharmacy Management
        </div>
      </div>
    </div>
  );
}
