import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CustomerFormDialog } from "../customer-form-dialog";
import { RecordPaymentDialog } from "../record-payment-dialog";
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
import { cn, formatCurrency, formatDateTime, formatOptionalText } from "@/lib/utils";
import { MessageCircle, Printer } from "lucide-react";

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
      .select("id, name, phone, address, area, credit_balance")
      .eq("id", customerId)
      .single(),
    supabase
      .from("customer_credit_transactions")
      .select("id, type, amount, note, created_at, sale_id")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("sales")
      .select(`
        id, 
        sale_number, 
        sale_date, 
        total, 
        payment_mode,
        sale_items (
          quantity,
          medicines (name)
        )
      `)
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
    <div className="flex flex-col gap-6">
      <PageIntro title={customer.name} />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-6 pt-6">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-3xl font-bold text-primary">
            {customer.name[0]}
          </div>
          <div className="min-w-[140px] flex-1">
            <p className="font-heading text-xl font-bold">{customer.name}</p>
            <p className="text-sm text-muted-foreground">{formatOptionalText(customer.phone)}</p>
            {customer.address ? (
              <p className="mt-1 text-sm text-muted-foreground">{customer.address}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-sm text-muted-foreground">{t("creditBalance")}</p>
            <p
              className={cn(
                "font-heading text-3xl font-bold",
                hasBalance ? "text-warning" : "text-success",
              )}
            >
              {formatCurrency(customer.credit_balance)}
            </p>
          </div>
          <div className="flex w-full gap-3 sm:w-auto flex-wrap">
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

      <Card>
        <CardHeader>
          <CardTitle>Detailed Purchase History (Bills)</CardTitle>
        </CardHeader>
        <CardContent>
          {sales && sales.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>Bill No.</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Items Purchased</TableHead>
                    <TableHead>Payment Mode</TableHead>
                    <TableHead className="text-right">Total Amount</TableHead>
                    <TableHead className="w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((sale: any) => {
                    const itemsList = sale.sale_items
                      ?.map((item: any) => `${item.medicines?.name} (x${item.quantity})`)
                      .join(", ");

                    return (
                      <TableRow key={sale.id}>
                        <TableCell className="font-medium whitespace-nowrap">
                          #{sale.sale_number}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(sale.sale_date)}
                        </TableCell>
                        <TableCell className="max-w-[300px] truncate">
                          {itemsList || "—"}
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground">
                            {sale.payment_mode}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-bold">
                          {formatCurrency(sale.total)}
                        </TableCell>
                        <TableCell className="text-right">
                          <a
                            href={`/dashboard/sales/${sale.id}/invoice`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary transition-colors"
                            title="Print Invoice"
                          >
                            <Printer className="h-4 w-4" />
                          </a>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border">
              <p className="text-sm text-muted-foreground">No bills created yet.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("ledgerTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {transactions && transactions.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>Date & Time</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Note / Details</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => {
                    const isCredit = transaction.amount > 0;
                    return (
                      <TableRow key={transaction.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(transaction.created_at)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-md px-2 py-1 text-xs font-medium",
                              isCredit
                                ? "bg-warning/10 text-warning"
                                : "bg-success/10 text-success"
                            )}
                          >
                            {transaction.type === "sale_credit"
                              ? t("typeSaleCredit")
                              : t("typePayment")}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-[300px] truncate text-muted-foreground">
                          {formatOptionalText(transaction.note, t("noNote"))}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-bold",
                            isCredit ? "text-warning" : "text-success"
                          )}
                        >
                          {isCredit ? "+" : "−"}
                          {formatCurrency(Math.abs(transaction.amount))}
                        </TableCell>
                        <TableCell className="text-right">
                          {transaction.type === "sale_credit" && transaction.sale_id && (
                            <a
                              href={`/dashboard/sales/${transaction.sale_id}/invoice`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary transition-colors"
                              title="Print Invoice"
                            >
                              <Printer className="h-4 w-4" />
                            </a>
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
              <p className="text-sm text-muted-foreground">{t("noTransactionsYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
