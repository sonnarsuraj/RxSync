import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CustomerFormDialog } from "../customer-form-dialog";
import { RecordPaymentDialog } from "../record-payment-dialog";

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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{customer.name}</h1>
          <p className="text-sm text-muted-foreground">{customer.phone}</p>
        </div>
        <div className="flex gap-2">
          <CustomerFormDialog
            customer={customer}
            trigger={<Button variant="outline">{t("editCustomer")}</Button>}
          />
          <RecordPaymentDialog
            customerId={customer.id}
            trigger={<Button>{t("recordPayment")}</Button>}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">{t("creditBalance")}:</span>
        {customer.credit_balance > 0 ? (
          <Badge variant="destructive" className="text-base">
            ₹{customer.credit_balance}
          </Badge>
        ) : (
          <span className="font-medium">₹0</span>
        )}
      </div>

      <div>
        <h2 className="mb-3 text-lg font-medium">{t("ledgerTitle")}</h2>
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
              {transactions.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell>{new Date(tx.created_at).toLocaleString()}</TableCell>
                  <TableCell>
                    {tx.type === "sale_credit" ? t("typeSaleCredit") : t("typePayment")}
                  </TableCell>
                  <TableCell
                    className={tx.amount > 0 ? "text-destructive" : "text-green-600"}
                  >
                    {tx.amount > 0 ? "+" : ""}
                    ₹{tx.amount}
                  </TableCell>
                  <TableCell>{tx.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noTransactionsYet")}</p>
        )}
      </div>
    </div>
  );
}
