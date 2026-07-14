import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CreditCard, MapPin, Phone, UserRound } from "lucide-react";
import { CustomerFormDialog } from "../customer-form-dialog";
import { RecordPaymentDialog } from "../record-payment-dialog";
import { PageIntro } from "@/components/page-intro";
import { Badge } from "@/components/ui/badge";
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
import { formatCurrency, formatDateTime, formatOptionalText } from "@/lib/utils";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const customerId = Number(id);
  const t = await getTranslations("Customers");

  const supabase = await createClient();
  const [{ data: customer }, { data: transactions }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, address, credit_balance")
      .eq("id", customerId)
      .single(),
    supabase
      .from("customer_credit_transactions")
      .select("id, type, amount, note, created_at")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
  ]);

  if (!customer) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        eyebrow={t("detailEyebrow")}
        title={customer.name}
        description={t("detailSubtitle")}
        icon={<UserRound className="h-5 w-5" />}
        action={
          <div className="flex flex-col gap-3 sm:flex-row">
            <CustomerFormDialog
              customer={customer}
              trigger={<Button variant="outline">{t("editCustomer")}</Button>}
            />
            <RecordPaymentDialog
              customerId={customer.id}
              trigger={<Button>{t("recordPayment")}</Button>}
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Phone className="h-4 w-4 text-primary" />
              {t("phone")}
            </CardTitle>
          </CardHeader>
          <CardContent>{formatOptionalText(customer.phone)}</CardContent>
        </Card>
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-primary" />
              {t("address")}
            </CardTitle>
          </CardHeader>
          <CardContent>{formatOptionalText(customer.address)}</CardContent>
        </Card>
        <Card className="section-panel border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4 text-primary" />
              {t("creditBalance")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {customer.credit_balance > 0 ? (
              <Badge variant="destructive" className="text-base">
                {formatCurrency(customer.credit_balance)}
              </Badge>
            ) : (
              <span className="font-medium">{formatCurrency(0)}</span>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="section-panel border-0">
        <CardHeader>
          <CardTitle className="text-base">{t("ledgerTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {transactions && transactions.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("type")}</TableHead>
                  <TableHead>{t("amount")}</TableHead>
                  <TableHead>{t("note")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{formatDateTime(transaction.created_at)}</TableCell>
                    <TableCell>
                      {transaction.type === "sale_credit" ? t("typeSaleCredit") : t("typePayment")}
                    </TableCell>
                    <TableCell
                      className={
                        transaction.amount > 0 ? "font-medium text-destructive" : "font-medium text-success"
                      }
                    >
                      {transaction.amount > 0 ? "+" : ""}
                      {formatCurrency(transaction.amount)}
                    </TableCell>
                    <TableCell>{formatOptionalText(transaction.note, t("noNote"))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="px-6 pb-6 text-sm text-muted-foreground">{t("noTransactionsYet")}</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
