import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserCheck, Users, Wallet } from "lucide-react";
import { CustomerFormDialog } from "./customer-form-dialog";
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
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatOptionalText } from "@/lib/utils";

export default async function CustomersPage() {
  const t = await getTranslations("Customers");
  const supabase = await createClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .order("name");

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
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<Users className="h-5 w-5" />}
        action={<CustomerFormDialog trigger={<Button>{t("addCustomer")}</Button>} />}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalCustomers}
          hint={t("metricCustomersHint")}
          icon={<Users className="h-4 w-4" />}
        />
        <MetricCard
          label={t("creditBalance")}
          value={formatCurrency(totalOutstanding)}
          hint={t("metricCreditHint")}
          icon={<Wallet className="h-4 w-4" />}
          iconTone="text-destructive"
        />
        <MetricCard
          label={t("typeSaleCredit")}
          value={customersWithCredit}
          hint={t("metricCreditCustomersHint")}
          icon={<UserCheck className="h-4 w-4" />}
          iconTone="text-amber-500"
        />
      </div>

      <Card className="section-panel border-0">
        <CardHeader className="soft-divider flex flex-row items-center justify-between pb-4">
          <CardTitle className="text-base">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {customers && customers.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("phone")}</TableHead>
                  <TableHead>{t("creditBalance")}</TableHead>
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
                        <Badge variant="destructive">{formatCurrency(customer.credit_balance)}</Badge>
                      ) : (
                        <span className="text-muted-foreground">{formatCurrency(0)}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/70 bg-white/75 shadow-inner">
                <Users className="h-10 w-10 text-primary/80" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noCustomersYet")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
