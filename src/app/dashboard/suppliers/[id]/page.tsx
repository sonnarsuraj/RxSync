import { notFound } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SupplierFormDialog } from "../supplier-form-dialog";
import { RecordSupplierPaymentDialog } from "../record-supplier-payment-dialog";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatDateTime, formatOptionalText } from "@/lib/utils";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { ReversePaymentButton } from "@/components/reverse-payment-button";
import { getCurrentProfile, canEditInventory, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { OpeningBalanceDialog } from "@/components/opening-balance-dialog";
import { CalendarCheck2, Camera, ShoppingCart, Undo2 } from "lucide-react";

const TYPE_KEY: Record<string, string> = {
  purchase_payable: "typePurchasePayable",
  payment: "typePayment",
  adjustment: "typeAdjustment",
};

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supplierId = Number(id);
  const t = await getTranslations("Suppliers");
  const tReturn = await getTranslations("SupplierReturn");

  const supabase = await createClient();
  const [{ data: supplier }, { data: transactions }, { data: purchases }] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name, phone, contact_person, gst_no, address, payable_balance")
      .eq("id", supplierId)
      .single(),
    supabase
      .from("supplier_payable_transactions")
      .select("id, type, amount, note, created_at, purchase_id, reversal_of, is_opening")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false }),
    supabase
      .from("purchases")
      .select("id, purchase_date, invoice_number, total, amount_paid")
      .eq("supplier_id", supplierId)
      .order("purchase_date", { ascending: false }),
  ]);

  if (!supplier) notFound();

  const hasBalance = supplier.payable_balance > 0;
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;
  const canReversePayments = !!profile && profile.role !== "staff";
  const canSetBalance = !!profile && canSetOpeningBalance(profile.role);
  // The opening balance on record: the sum of the rows marked is_opening (a correction adds a difference row).
  const currentOpening =
    Math.round((transactions ?? []).filter((tx) => tx.is_opening).reduce((sum, tx) => sum + Number(tx.amount), 0) * 100) / 100;
  const reversedTxIds = new Set(
    (transactions ?? []).filter((tx) => tx.reversal_of !== null).map((tx) => tx.reversal_of as number),
  );
  const payableMessage = `Hello ${supplier.name},\nOur current outstanding payable to you is ${formatCurrency(supplier.payable_balance)}. We'll settle this soon. Thank you!`;

  return (
    <div className="flex flex-col gap-3.5">
      <PageIntro
        title={supplier.name}
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-lg font-bold text-primary">
            {supplier.name[0]}
          </div>
          <div className="min-w-[8.75rem] flex-1">
            <p className="font-heading text-lg font-bold">{supplier.name}</p>
            <p className="text-xs text-muted-foreground">{formatOptionalText(supplier.phone)}</p>
            {supplier.contact_person ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{supplier.contact_person}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-[0.6875rem] text-muted-foreground">{t("outstandingBalance")}</p>
            <p
              className={cn(
                "font-heading text-2xl font-bold",
                hasBalance ? "text-warning" : "text-success",
              )}
            >
              {formatCurrency(supplier.payable_balance)}
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto flex-wrap">
            {hasBalance && (
              <WhatsAppShareButton
                defaultPhone={supplier.phone}
                message={payableMessage}
                label="Reminder"
                className="w-full flex-1 sm:flex-none"
              />
            )}
            <Button
              variant="outline"
              render={<Link href={`/dashboard/suppliers/${supplier.id}/visit`} />}
              nativeButton={false}
              className="flex-1 sm:flex-none gap-1.5"
            >
              <CalendarCheck2 className="h-4 w-4" />
              <span>{t("salesmanVisit")}</span>
            </Button>
            {canEdit ? (
              <Button
                render={<Link href={`/dashboard/purchases/new?supplierId=${supplier.id}`} />}
                nativeButton={false}
                className="flex-1 sm:flex-none gap-1.5"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>{t("newPurchase")}</span>
              </Button>
            ) : null}
            <Button
              variant="outline"
              render={<Link href={`/dashboard/suppliers/${supplier.id}/visit`} />}
              nativeButton={false}
              className="flex-1 sm:flex-none gap-1.5"
            >
              <CalendarCheck2 className="h-4 w-4" />
              <span>{t("salesmanVisit")}</span>
            </Button>
            {canEdit ? (
              <Button
                variant="outline"
                render={<Link href={`/dashboard/purchases/new?supplierId=${supplier.id}&scan=1`} />}
                nativeButton={false}
                className="flex-1 sm:flex-none gap-1.5"
              >
                <Camera className="h-4 w-4" />
                <span>{t("scanBill")}</span>
              </Button>
            ) : null}
            <Button
              variant="outline"
              render={<Link href={`/dashboard/suppliers/${supplier.id}/visit`} />}
              nativeButton={false}
              className="flex-1 sm:flex-none gap-1.5"
            >
              <CalendarCheck2 className="h-4 w-4" />
              <span>{t("salesmanVisit")}</span>
            </Button>
            {canEdit ? (
              <Button
                variant="outline"
                render={<Link href={`/dashboard/suppliers/return?supplier=${supplier.id}`} />}
                nativeButton={false}
                className="flex-1 sm:flex-none gap-1.5"
              >
                <Undo2 className="h-4 w-4" />
                <span>{tReturn("title")}</span>
              </Button>
            ) : null}
            <SupplierFormDialog
              supplier={supplier}
              trigger={
                <Button variant="outline" className="flex-1 sm:flex-none">
                  {t("editTitle")}
                </Button>
              }
            />
            {canSetBalance ? (
              <OpeningBalanceDialog
                party="supplier"
                customerId={supplier.id}
                customerName={supplier.name}
                currentOpening={currentOpening}
                trigger={
                  <Button variant="outline" className="flex-1 sm:flex-none">
                    {currentOpening === 0 ? t("addOpeningBalance") : t("editOpeningBalance")}
                  </Button>
                }
              />
            ) : null}
            <RecordSupplierPaymentDialog
              supplierId={supplier.id}
              currentBalance={supplier.payable_balance}
              trigger={<Button className="flex-1 sm:flex-none">{t("recordPayment")}</Button>}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="gap-0 py-1.5">
        <CardHeader className="pb-1">
          <CardTitle className="text-sm">{t("ledgerTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col">
          {transactions && transactions.length > 0 ? (
            transactions.map((transaction) => {
              const isPayable = transaction.amount > 0;
              const isReversed = reversedTxIds.has(transaction.id);
              // Only standalone payments — one taken with a purchase is
              // corrected by editing that purchase instead.
              const canReverse =
                canReversePayments && transaction.type === "payment" && transaction.purchase_id === null && !isReversed;
              return (
                <div
                  key={transaction.id}
                  className="flex items-center justify-between gap-3 border-t border-dashed border-border py-2.5 first:border-t-0"
                >
                  <div className="min-w-0">
                    <p className={cn("text-sm font-bold", isPayable ? "text-warning" : "text-success")}>
                      {t(TYPE_KEY[transaction.type] ?? "typeAdjustment")}
                      {isReversed ? (
                        <span className="ml-2 rounded-md bg-destructive/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-destructive">
                          {t("paymentReversed")}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-[0.65625rem] text-muted-foreground">
                      {formatDateTime(transaction.created_at)} ·{" "}
                      {formatOptionalText(transaction.note, t("noNote"))}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={cn("font-bold", isPayable ? "text-warning" : "text-success")}>
                      {isPayable ? "+" : "−"}
                      {formatCurrency(Math.abs(transaction.amount))}
                    </span>
                    {canReverse ? (
                      <ReversePaymentButton
                        party="supplier"
                        partyId={supplier.id}
                        transactionId={transaction.id}
                        amount={Math.abs(transaction.amount)}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("noTransactionsYet")}</p>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 py-1.5">
        <CardHeader className="pb-1">
          <CardTitle className="text-sm">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col">
          {purchases && purchases.length > 0 ? (
            purchases.map((purchase) => (
              <div
                key={purchase.id}
                className="flex items-center justify-between gap-3 border-t border-dashed border-border py-2.5 first:border-t-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    <Link href={`/dashboard/purchases/${purchase.id}/edit`} className="hover:underline">
                      {formatOptionalText(purchase.invoice_number)}
                    </Link>
                  </p>
                  <p className="truncate text-[0.65625rem] text-muted-foreground">
                    {formatDateTime(purchase.purchase_date)}
                    {purchase.amount_paid < purchase.total
                      ? ` · ${formatCurrency(purchase.total - purchase.amount_paid)} due`
                      : ""}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-foreground">
                  {formatCurrency(purchase.total)}
                </span>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("noPurchasesYet")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
