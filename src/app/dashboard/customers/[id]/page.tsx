import { notFound } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Receipt, Repeat } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CustomerFormDialog } from "../customer-form-dialog";
import { RecordPaymentDialog } from "../record-payment-dialog";
import { PaymentRequestButton } from "@/components/payment-request-button";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { paymentModeLabel } from "@/lib/payment-split";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { cn, formatCurrency, formatDateTime, formatOptionalText } from "@/lib/utils";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import { PaymentReceiptDialog } from "@/components/payment-receipt-dialog";
import { ReversePaymentButton } from "@/components/reverse-payment-button";
import { CustomerManageActions } from "./customer-manage-actions";
import { OpeningBalanceDialog } from "@/components/opening-balance-dialog";
import { PromiseCard, type PromiseItem } from "./promise-card";
import { StatementActions } from "./statement-actions";
import { StatementPdfButton, type StatementPdfData, type StatementPdfRow } from "./statement-pdf";
import { buildStatementLines, statementAmount, type StatementEntry } from "@/lib/customer-statement";
import { todayKeyIST } from "@/lib/promises";

type SaleWithItems = {
  id: number;
  sale_number: string;
  sale_date: string;
  total: number;
  payment_mode: string;
  cash_portion?: number | null;
  status: string;
  sale_items: { quantity: number; medicines: { name: string } | null }[] | null;
};

type CreditTransaction = {
  id: number;
  type: string;
  amount: number;
  note: string | null;
  created_at: string;
  sale_id: number | null;
  reversal_of: number | null;
  is_opening: boolean;
};

/**
 * One unified, chronological row type combining bills (from `sales`) and
 * standalone ledger events (`customer_credit_transactions` of type "payment"/
 * "adjustment" — "sale_credit" rows are folded into their own bill row below
 * instead of appearing separately, since that's just the credited portion of
 * a bill already shown). `balanceAfter` is computed once, oldest-first, so
 * every row can show "what was owed right after this happened" directly.
 */
type MergedRow =
  | {
      kind: "bill";
      key: string;
      timestamp: string;
      saleId: number;
      billNo: string;
      items: string;
      paymentMode: string;
      isCancelled: boolean;
      billTotal: number;
      creditedAmount: number;
      balanceAfter: number;
    }
  | {
      kind: "payment" | "adjustment";
      key: string;
      txId: number;
      timestamp: string;
      note: string;
      amount: number;
      // Standalone payment that can still be reversed / already was.
      canReverse: boolean;
      isReversed: boolean;
      balanceAfter: number;
    };

const LEDGER_PAGE_SIZE = 50;

const formatDob = (key: string) =>
  new Date(`${key.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page: pageParam } = await searchParams;
  const customerId = Number(id);
  const t = await getTranslations("Customers");
  const tp = await getTranslations("CustomersPlus");

  const supabase = await createClient();
  const [{ data: customer }, { data: transactions }, { data: sales }, { data: promiseRows }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, address, area, gst_number, fssai_number, drug_license_no, credit_balance, credit_limit, is_active, date_of_birth, allergies, conditions, profile_notes, stores(name)")
      .eq("id", customerId)
      .single(),
    // The running balance is computed from EVERY entry, so read them all (PostgREST returns at most 1000 per
    // request) and page only what is drawn below.
    fetchAllRows((from, to) =>
      supabase
        .from("customer_credit_transactions")
        .select("id, type, amount, note, created_at, sale_id, reversal_of, is_opening")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("sales")
        .select(`
        id,
        sale_number,
        sale_date,
        total,
        payment_mode,
        cash_portion,
        status,
        sale_items (
          quantity,
          medicines (name)
        )
      `)
        .eq("customer_id", customerId)
        .order("sale_date", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ),
    supabase
      .from("customer_promises")
      .select("id, promised_amount, promised_on, status, note")
      .eq("customer_id", customerId)
      .order("promised_on", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
  ]);

  if (!customer) notFound();

  const saleList = (sales ?? []) as unknown as SaleWithItems[];
  const transactionList = (transactions ?? []) as CreditTransaction[];

  const saleItemsMap = new Map<number, string>();
  saleList.forEach((sale) => {
    const itemsList = sale.sale_items
      ?.map((item) => `${item.medicines?.name} (x${item.quantity})`)
      .join(", ");
    saleItemsMap.set(sale.id, itemsList || "—");
  });

  // Every amount that ever moves the Udhaar balance is a customer_credit_transactions
  // row — that's the single source of truth the balance trigger itself uses. A
  // bill's own "credited" portion sums every *silent* ledger row linked to its
  // sale_id (the original sale_credit plus any update_sale_payment corrections —
  // fixing a wrong cash/Udhaar click after the fact — both always leave `note`
  // null), not just the original sale_credit one, so a later correction isn't
  // missed and the bill doesn't show a stale pre-edit amount. A sale *return*
  // also links its reversal to the same sale_id, but always sets a `note`
  // ("Sale return RET-...") — those must stay their own standalone row instead
  // of being silently absorbed, or the return becomes invisible as an event and
  // its balance effect gets misdated to the original sale's timestamp.
  const isSilentSaleCorrection = (tx: CreditTransaction) => !!tx.sale_id && !tx.note;

  const creditTotalBySaleId = new Map<number, number>();
  for (const tx of transactionList) {
    if (!isSilentSaleCorrection(tx)) continue;
    creditTotalBySaleId.set(tx.sale_id as number, (creditTotalBySaleId.get(tx.sale_id as number) ?? 0) + tx.amount);
  }

  const unmergedRows: MergedRow[] = [];

  for (const sale of saleList) {
    unmergedRows.push({
      kind: "bill",
      key: `bill-${sale.id}`,
      timestamp: sale.sale_date,
      saleId: sale.id,
      billNo: sale.sale_number,
      items: saleItemsMap.get(sale.id) || "—",
      paymentMode: paymentModeLabel(sale),
      isCancelled: sale.status === "cancelled",
      billTotal: sale.total,
      creditedAmount: creditTotalBySaleId.get(sale.id) ?? 0,
      balanceAfter: 0,
    });
  }

  const profile = await getCurrentProfile();
  const canReversePayments = !!profile && profile.role !== "staff";
  const canSetBalance = !!profile && canSetOpeningBalance(profile.role);
  // The opening balance on record: the sum of the rows marked is_opening (a correction adds a difference row).
  const currentOpening =
    Math.round(transactionList.filter((tx) => tx.is_opening).reduce((sum, tx) => sum + Number(tx.amount), 0) * 100) / 100;
  const reversedTxIds = new Set(
    transactionList.filter((tx) => tx.reversal_of !== null).map((tx) => tx.reversal_of as number),
  );

  for (const tx of transactionList) {
    if (isSilentSaleCorrection(tx)) continue; // folded into its bill row above
    const isStandalonePayment = tx.type === "payment" && tx.sale_id === null;
    unmergedRows.push({
      kind: tx.type === "adjustment" ? "adjustment" : "payment",
      key: `tx-${tx.id}`,
      txId: tx.id,
      timestamp: tx.created_at,
      note: tx.note || "",
      amount: tx.amount,
      canReverse: canReversePayments && isStandalonePayment && !reversedTxIds.has(tx.id),
      isReversed: reversedTxIds.has(tx.id),
      balanceAfter: 0,
    });
  }

  // Oldest-first to accumulate the running balance correctly, then reversed
  // for display (newest first) — a bill with no linked sale_credit row (paid
  // fully in cash/UPI/card) doesn't move the balance at all.
  unmergedRows.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  let runningBalance = 0;
  const mergedRows: MergedRow[] = unmergedRows.map((row) => {
    runningBalance += row.kind === "bill" ? row.creditedAmount : row.amount;
    return { ...row, balanceAfter: runningBalance };
  });
  mergedRows.reverse();

  // Only the drawn page; the running balance above already used every row.
  const totalRows = mergedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / LEDGER_PAGE_SIZE));
  const ledgerPage = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
  const pagedRows = mergedRows.slice((ledgerPage - 1) * LEDGER_PAGE_SIZE, ledgerPage * LEDGER_PAGE_SIZE);

  const balance = customer.credit_balance;
  const hasBalance = balance > 0;
  const storeName = (customer as unknown as { stores: { name: string } | null })?.stores?.name || "RxSync Pharmacy";
  const promiseList: PromiseItem[] = (promiseRows ?? []).map((p) => ({ ...p, promised_amount: Number(p.promised_amount) })) as PromiseItem[];
  const todayKey = todayKeyIST();

  // WhatsApp statement: the last 10 balance-moving lines, in the user's language.
  const statementEntries: StatementEntry[] = mergedRows.flatMap((row): StatementEntry[] => {
    if (row.kind === "bill") return row.creditedAmount !== 0 ? [{ timestamp: row.timestamp, kind: "bill", amount: row.creditedAmount }] : [];
    return [{ timestamp: row.timestamp, kind: row.kind, amount: row.amount }];
  });
  const statementLines = buildStatementLines(statementEntries, {
    bill: tp("stmtBill"),
    payment: tp("stmtPayment"),
    adjustment: tp("stmtAdjustment"),
  });
  const balanceText =
    balance > 0
      ? tp("stmtOwes", { amount: statementAmount(balance) })
      : balance < 0
        ? tp("stmtAdvance", { amount: statementAmount(balance) })
        : tp("stmtSettled");
  const statementText = tp("stmtMessage", {
    name: customer.name,
    store: storeName,
    balance: balanceText,
    count: statementLines.length,
    lines: statementLines.join("\n"),
  });
  // PDF statement: every line that moved the balance, oldest first, with its running balance (already worked out over
  // the full history above). A very long history keeps the latest lines and opens with the balance brought forward.
  const STATEMENT_PDF_MAX_ROWS = 400;
  const istDay = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  const movingRows = [...mergedRows].reverse().flatMap((row): StatementPdfRow[] => {
    const movement = row.kind === "bill" ? row.creditedAmount : row.amount;
    if (!movement) return [];
    const particulars =
      row.kind === "bill"
        ? `Bill ${row.billNo}${row.isCancelled ? " (cancelled)" : ""}${row.items && row.items !== "—" ? ` · ${row.items}` : ""}`
        : row.kind === "payment"
          ? row.note ? `Payment received · ${row.note}` : "Payment received"
          : row.note || "Adjustment";
    return [{
      date: istDay(row.timestamp),
      particulars: particulars.length > 110 ? `${particulars.slice(0, 107)}…` : particulars,
      debit: movement > 0 ? movement : 0,
      credit: movement < 0 ? -movement : 0,
      balance: row.balanceAfter,
    }];
  });
  const pdfRows =
    movingRows.length > STATEMENT_PDF_MAX_ROWS
      ? (() => {
          const kept = movingRows.slice(-STATEMENT_PDF_MAX_ROWS);
          const first = kept[0];
          const broughtForward = first.balance - first.debit + first.credit;
          return [{ date: first.date, particulars: "Balance brought forward", debit: 0, credit: 0, balance: broughtForward }, ...kept];
        })()
      : movingRows;
  const statementPdfData: StatementPdfData = {
    storeName,
    customerName: customer.name,
    customerPhone: customer.phone,
    customerId: customer.id,
    generatedLabel: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }),
    rows: pdfRows,
    closingBalance: Number(balance),
    balanceText,
  };

  const reminderMessage = `Namaste ${customer.name},\nThis is a payment reminder from ${storeName}. Your outstanding Udhaar balance is ${formatCurrency(balance)}. Please arrange for payment at your earliest convenience. Thank you!`;

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title={customer.name}
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-6 pt-6">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-3xl font-bold text-primary">
            {customer.name[0]}
          </div>
          <div className="min-w-[8.75rem] flex-1">
            <p className="font-heading text-xl font-bold">
              {customer.name}
              {!customer.is_active ? (
                <span className="ml-2 rounded-md bg-muted px-2 py-0.5 align-middle text-xs font-medium text-muted-foreground">
                  {t("inactive")}
                </span>
              ) : null}
            </p>
            <p className="text-sm text-muted-foreground">{formatOptionalText(customer.phone)}</p>
            {customer.address ? (
              <p className="mt-1 text-sm text-muted-foreground">{customer.address}</p>
            ) : null}
            {customer.allergies ? (
              <p className="mt-2 inline-flex max-w-full items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 break-words">{tp("allergies")}: {customer.allergies}</span>
              </p>
            ) : null}
            {customer.conditions || customer.date_of_birth || customer.profile_notes ? (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {customer.conditions ? <span>{tp("conditions")}: {customer.conditions}</span> : null}
                {customer.date_of_birth ? <span>{tp("dateOfBirth")}: {formatDob(customer.date_of_birth)}</span> : null}
                {customer.profile_notes ? <span className="whitespace-pre-line">{tp("profileNotes")}: {customer.profile_notes}</span> : null}
              </p>
            ) : null}
            {customer.gst_number || customer.fssai_number || customer.drug_license_no ? (
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                {customer.gst_number ? <span>{t("gstNumber")}: {customer.gst_number}</span> : null}
                {customer.fssai_number ? <span>{t("fssaiNumber")}: {customer.fssai_number}</span> : null}
                {customer.drug_license_no ? <span>{t("drugLicenseNo")}: {customer.drug_license_no}</span> : null}
              </p>
            ) : null}
          </div>
          <div className="w-full text-left sm:w-auto sm:text-right">
            <p className="text-sm text-muted-foreground">{t("creditBalance")}</p>
            <p
              className={cn(
                "font-heading text-2xl sm:text-3xl font-bold",
                hasBalance ? "text-warning" : "text-success",
              )}
            >
              {balance < 0 ? `Advance Credit: ${formatCurrency(Math.abs(balance))}` : formatCurrency(balance)}
            </p>
            <p className="text-xs text-muted-foreground">
              {balance > 0
                ? t("dueBalanceNote")
                : balance < 0
                  ? t("advanceBalanceNote", { amount: formatCurrency(Math.abs(balance)) })
                  : t("settledBalanceNote")}
            </p>
            {customer.credit_limit ? (
              <p className="text-xs text-muted-foreground">
                {t("creditLimit")}: {formatCurrency(customer.credit_limit)}
              </p>
            ) : null}
          </div>
          <div className="flex w-full gap-3 sm:w-auto flex-wrap">
            {hasBalance && (
              <WhatsAppShareButton
                defaultPhone={customer.phone}
                message={reminderMessage}
                label="Reminder"
                className="w-full flex-1 sm:flex-none"
              />
            )}
            {customer.is_active ? (
              <Button
                render={<Link href={`/dashboard/billing?customer=${customer.id}`} />}
                nativeButton={false}
                className="flex-1 sm:flex-none gap-1.5"
              >
                <Receipt className="h-4 w-4" />
                <span>{t("billCustomer")}</span>
              </Button>
            ) : null}
            <CustomerFormDialog
              customer={customer}
              trigger={
                <Button variant="outline" className="flex-1 sm:flex-none">
                  {t("editCustomer")}
                </Button>
              }
            />
            {canSetBalance ? (
              <OpeningBalanceDialog
                customerId={customer.id}
                customerName={customer.name}
                currentOpening={currentOpening}
                trigger={
                  <Button variant="outline" className="flex-1 sm:flex-none">
                    {currentOpening === 0 ? t("addOpeningBalance") : t("editOpeningBalance")}
                  </Button>
                }
              />
            ) : null}
            <RecordPaymentDialog
              customerId={customer.id}
              customerName={customer.name}
              customerPhone={customer.phone}
              currentBalance={customer.credit_balance}
              trigger={<Button className="flex-1 sm:flex-none">{t("recordPayment")}</Button>}
            />
            <StatementActions phone={customer.phone} text={statementText} />
            <StatementPdfButton data={statementPdfData} />
            {customer.credit_balance > 0 ? (
              <PaymentRequestButton
                customerId={customer.id}
                customerName={customer.name}
                phone={customer.phone}
                size="default"
                className="flex-1 sm:flex-none"
              />
            ) : null}
            {canReversePayments ? (
              <CustomerManageActions
                customerId={customer.id}
                customerName={customer.name}
                isActive={customer.is_active}
                canMerge={profile?.role === "owner" || profile?.role === "pharmacist" || profile?.role === "platform_admin"}
              />
            ) : null}
          </div>
        </CardContent>
      </Card>

      <PromiseCard customerId={customer.id} promises={promiseList} today={todayKey} />

      <Card>
        <CardHeader>
          <CardTitle>{t("billHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {totalPages > 1 ? (
            <div className="mb-3 flex justify-end">
              <PaginationBar
                page={ledgerPage}
                totalPages={totalPages}
                totalItems={totalRows}
                pageSize={LEDGER_PAGE_SIZE}
                prevHref={`/dashboard/customers/${customerId}?page=${ledgerPage - 1}`}
                nextHref={`/dashboard/customers/${customerId}?page=${ledgerPage + 1}`}
                itemLabel="entries"
              />
            </div>
          ) : null}
          {mergedRows.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead className="hidden @3xl/table:table-cell">{t("dateTimeLabel")}</TableHead>
                    <TableHead>{t("detailsLabel")}</TableHead>
                    <TableHead className="hidden @3xl/table:table-cell text-right">{t("totalAmountLabel")}</TableHead>
                    <TableHead className="hidden @3xl/table:table-cell text-right">{t("billedLabel")}</TableHead>
                    <TableHead className="hidden @3xl/table:table-cell text-right">{t("receivedLabel")}</TableHead>
                    <TableHead className="text-right">{t("balanceAfterLabel")}</TableHead>
                    <TableHead className="w-[5.625rem]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedRows.map((row) => {
                    if (row.kind === "bill") {
                      return (
                        <TableRow key={row.key}>
                          <TableCell className="hidden @3xl/table:table-cell whitespace-nowrap text-muted-foreground">
                            {formatDateTime(row.timestamp)}
                          </TableCell>
                          <TableCell className="max-w-[20rem]">
                            <a
                              href={`/dashboard/sales/${row.saleId}/invoice`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium hover:underline"
                            >
                              #{row.billNo}
                            </a>
                            <span className="ml-2 inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[0.625rem] font-medium capitalize text-secondary-foreground">
                              {row.paymentMode}
                            </span>
                            {row.isCancelled ? (
                              <span className="ml-1 inline-flex items-center rounded-md bg-destructive/10 px-2 py-0.5 text-[0.625rem] font-medium text-destructive">
                                {t("billCancelled")}
                              </span>
                            ) : null}
                            <p className="mt-1 truncate text-xs text-muted-foreground">{row.items}</p>
                            {/* Phones: date + amounts (their columns are hidden). */}
                            <p className="mt-1 text-[0.6875rem] text-muted-foreground @3xl/table:hidden">
                              {formatDateTime(row.timestamp)} · {t("totalAmountLabel")} {formatCurrency(row.billTotal)}
                              {row.creditedAmount > 0 ? (
                                <span className="text-warning"> · {t("billedLabel")} +{formatCurrency(row.creditedAmount)}</span>
                              ) : null}
                            </p>
                          </TableCell>
                          <TableCell className="hidden @3xl/table:table-cell text-right font-bold whitespace-nowrap">
                            {formatCurrency(row.billTotal)}
                          </TableCell>
                          <TableCell className="hidden @3xl/table:table-cell text-right font-medium text-warning whitespace-nowrap">
                            {row.creditedAmount > 0 ? formatCurrency(row.creditedAmount) : "—"}
                          </TableCell>
                          <TableCell className="hidden @3xl/table:table-cell text-right text-muted-foreground">—</TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-bold whitespace-nowrap",
                              row.balanceAfter > 0 ? "text-warning" : "text-success",
                            )}
                          >
                            {formatCurrency(row.balanceAfter)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Link
                                href={`/dashboard/billing?repeat=${row.saleId}`}
                                title={t("repeatBill")}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <Repeat className="h-4 w-4" />
                              </Link>
                              <InvoiceShareDialog
                                saleId={row.saleId}
                                billNo={row.billNo}
                                customerName={customer.name}
                                customerPhone={customer.phone}
                                total={row.billTotal}
                                saleDateLabel={formatDateTime(row.timestamp)}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    }

                    const isPositive = row.amount > 0;
                    return (
                      <TableRow key={row.key}>
                        <TableCell className="hidden @3xl/table:table-cell whitespace-nowrap text-muted-foreground">
                          {formatDateTime(row.timestamp)}
                        </TableCell>
                        <TableCell className="max-w-[20rem]">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-md px-2 py-1 text-xs font-medium",
                              isPositive ? "bg-amber-100 dark:bg-amber-400/15 text-warning" : "bg-success/10 text-success",
                            )}
                          >
                            {row.kind === "adjustment" ? t("typeAdjustment") : t("typePayment")}
                          </span>
                          {row.isReversed ? (
                            <span className="ml-1 inline-flex items-center rounded-md bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">
                              {t("paymentReversed")}
                            </span>
                          ) : null}
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {formatOptionalText(row.note, t("noNote"))}
                          </p>
                          <p className="mt-1 text-[0.6875rem] text-muted-foreground @3xl/table:hidden">
                            {formatDateTime(row.timestamp)} ·{" "}
                            <span className={isPositive ? "text-warning" : "text-success"}>
                              {isPositive ? `+${formatCurrency(row.amount)}` : `−${formatCurrency(Math.abs(row.amount))}`}
                            </span>
                          </p>
                        </TableCell>
                        <TableCell className="hidden @3xl/table:table-cell text-right text-muted-foreground">—</TableCell>
                        <TableCell className="hidden @3xl/table:table-cell text-right font-medium text-warning whitespace-nowrap">
                          {isPositive ? formatCurrency(row.amount) : "—"}
                        </TableCell>
                        <TableCell className="hidden @3xl/table:table-cell text-right font-medium text-success whitespace-nowrap">
                          {isPositive ? "—" : formatCurrency(Math.abs(row.amount))}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-bold whitespace-nowrap",
                            row.balanceAfter > 0 ? "text-warning" : "text-success",
                          )}
                        >
                          {formatCurrency(row.balanceAfter)}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.kind === "payment" && (
                            <div className="flex items-center justify-end gap-1">
                              <PaymentReceiptDialog
                                customerId={customer.id}
                                customerName={customer.name}
                                customerPhone={customer.phone}
                                transactionId={row.txId}
                                amount={Math.abs(row.amount)}
                                date={row.timestamp}
                                note={row.note}
                                balanceAfter={row.balanceAfter}
                              />
                              {row.canReverse ? (
                                <ReversePaymentButton
                                  party="customer"
                                  partyId={customer.id}
                                  transactionId={row.txId}
                                  amount={Math.abs(row.amount)}
                                />
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border">
              <p className="text-sm text-muted-foreground">{t("noBillsYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
