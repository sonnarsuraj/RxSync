import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CustomerFormDialog } from "../customer-form-dialog";
import { RecordPaymentDialog } from "../record-payment-dialog";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatDateTime, formatOptionalText } from "@/lib/utils";

import { MessageCircle } from "lucide-react";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const customerId = Number(id);
  const t = await getTranslations("Customers");

  const supabase = await createClient();
  const [{ data: customer }, { data: transactions }, { data: sales }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, address, credit_balance")
      .eq("id", customerId)
      .single(),
    supabase
      .from("customer_credit_transactions")
      .select("id, type, amount, note, created_at, sale_id")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("sales")
      .select("id, sale_number, sale_date, total, payment_mode")
      .eq("customer_id", customerId)
      .order("sale_date", { ascending: false }),
  ]);

  if (!customer) notFound();

  const hasBalance = customer.credit_balance > 0;

  let whatsappUrl = "";
  if (hasBalance && customer.phone) {
    const whatsappNumber = customer.phone.replace(/\D/g, "");
    const finalNumber = whatsappNumber.length === 10 ? `91${whatsappNumber}` : whatsappNumber;
    const whatsappMessage = encodeURIComponent(
      `Hello ${customer.name},\nThis is a friendly reminder that your outstanding credit balance is ${formatCurrency(customer.credit_balance)}. Please arrange for payment at your earliest convenience. Thank you!`
    );
    whatsappUrl = `https://wa.me/${finalNumber}?text=${whatsappMessage}`;
  }

  return (
    <div className="flex flex-col gap-3.5">
      <PageIntro title={customer.name} />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-lg font-bold text-primary">
            {customer.name[0]}
          </div>
          <div className="min-w-[140px] flex-1">
            <p className="font-heading text-lg font-bold">{customer.name}</p>
            <p className="text-xs text-muted-foreground">{formatOptionalText(customer.phone)}</p>
            {customer.address ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{customer.address}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-[11px] text-muted-foreground">{t("creditBalance")}</p>
            <p
              className={cn(
                "font-heading text-2xl font-bold",
                hasBalance ? "text-warning" : "text-success",
              )}
            >
              {formatCurrency(customer.credit_balance)}
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto flex-wrap">
            {hasBalance && customer.phone && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-none"
              >
                <Button variant="outline" className="w-full text-[#25D366] hover:text-[#128C7E] hover:bg-[#25D366]/10 border-[#25D366]/30">
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Reminder
                </Button>
              </a>
            )}
            <CustomerFormDialog
              customer={customer}
              trigger={
                <Button variant="outline" className="flex-1 sm:flex-none">
                  {t("editCustomer")}
                </Button>
              }
            />
            <RecordPaymentDialog
              customerId={customer.id}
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
              const isCredit = transaction.amount > 0;
              return (
                <div
                  key={transaction.id}
                  className="flex items-center justify-between gap-3 border-t border-dashed border-border py-2.5 first:border-t-0"
                >
                  <div className="min-w-0">
                    <p className={cn("text-sm font-bold", isCredit ? "text-warning" : "text-success")}>
                      {transaction.type === "sale_credit" ? t("typeSaleCredit") : t("typePayment")}
                    </p>
                    <p className="truncate text-[10.5px] text-muted-foreground">
                      {formatDateTime(transaction.created_at)} ·{" "}
                      {formatOptionalText(transaction.note, t("noNote"))}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={cn("shrink-0 font-bold", isCredit ? "text-warning" : "text-success")}>
                      {isCredit ? "+" : "−"}
                      {formatCurrency(Math.abs(transaction.amount))}
                    </span>
                    {transaction.type === "sale_credit" && transaction.sale_id && (
                      <a 
                        href={`/dashboard/sales/${transaction.sale_id}/invoice`} 
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted-foreground hover:text-primary transition-colors"
                        title="Print Invoice"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>
                      </a>
                    )}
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
          <CardTitle className="text-sm">All Bills & Invoices</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col">
          {sales && sales.length > 0 ? (
            sales.map((sale) => (
              <div
                key={sale.id}
                className="flex items-center justify-between gap-3 border-t border-dashed border-border py-2.5 first:border-t-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    #{sale.sale_number}
                  </p>
                  <p className="truncate text-[10.5px] text-muted-foreground">
                    {formatDateTime(sale.sale_date)} · {sale.payment_mode}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="shrink-0 font-bold text-foreground">
                    {formatCurrency(sale.total)}
                  </span>
                  <a 
                    href={`/dashboard/sales/${sale.id}/invoice`} 
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-primary transition-colors"
                    title="Print Invoice"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>
                  </a>
                </div>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">No bills created yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
