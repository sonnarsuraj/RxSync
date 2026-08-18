import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Users, Banknote } from "lucide-react";
import { CustomerFormDialog } from "./customer-form-dialog";
import { CustomerSearch } from "./customer-search";
import { RecordPaymentDialog } from "./record-payment-dialog";
import { MetricCard } from "@/components/metric-card";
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
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatOptionalText } from "@/lib/utils";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const t = await getTranslations("Customers");
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .order("name");

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  if (q) {
    query = query.ilike("name", `%${q}%`);
  }

  const { data: customers } = await query;

  const totalCustomers = customers?.length ?? 0;
  const totalOutstanding =
    customers?.reduce(
      (sum, customer) => sum + (customer.credit_balance > 0 ? customer.credit_balance : 0),
      0,
    ) ?? 0;
  const customersWithCredit = customers?.filter((customer) => customer.credit_balance > 0).length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={<CustomerFormDialog trigger={<Button>{t("addCustomer")}</Button>} />}
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalCustomers}
          hint={t("metricCustomersHint")}
        />
        <MetricCard
          label={t("creditBalance")}
          value={formatCurrency(totalOutstanding)}
          hint={t("metricCreditHint")}
          tone="warning"
        />
        <MetricCard
          label={t("typeSaleCredit")}
          value={customersWithCredit}
          hint={t("metricCreditCustomersHint")}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">{t("title")}</CardTitle>
          <div className="sm:w-80">
            <CustomerSearch initialQuery={q ?? ""} />
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {customers && customers.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("phone")}</TableHead>
                  <TableHead>{t("creditBalance")}</TableHead>
                  <TableHead className="w-[150px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="font-medium">
                      <Link
                        href={`/dashboard/customers/${customer.id}`}
                        className="-my-1.5 inline-block py-1.5 hover:text-primary hover:underline"
                      >
                        {customer.name}
                      </Link>
                    </TableCell>
                    <TableCell>{formatOptionalText(customer.phone)}</TableCell>
                    <TableCell>
                      {customer.credit_balance > 0 ? (
                        <Badge variant="warning">{formatCurrency(customer.credit_balance)}</Badge>
                      ) : (
                        <span className="text-muted-foreground">{formatCurrency(0)}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <RecordPaymentDialog
                        customerId={customer.id}
                        customerName={customer.name}
                        customerPhone={customer.phone}
                        currentBalance={customer.credit_balance}
                        trigger={
                          <Button variant="outline" size="sm" className="h-8 gap-2">
                            <Banknote className="h-3.5 w-3.5" />
                            {t("recordPayment")}
                          </Button>
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                <Users className="h-10 w-10 text-muted-foreground" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                {q ? "No customers match your search." : t("noCustomersYet")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
