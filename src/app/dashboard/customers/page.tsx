import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Users, Wallet, UserCheck } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerFormDialog } from "./customer-form-dialog";

export default async function CustomersPage() {
  const t = await getTranslations("Customers");

  const supabase = await createClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .order("name");

  const totalCustomers = customers?.length ?? 0;
  const totalOutstanding =
    customers?.reduce((sum, c) => sum + (c.credit_balance > 0 ? c.credit_balance : 0), 0) ?? 0;
  const customersWithCredit = customers?.filter((c) => c.credit_balance > 0).length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-8 shadow-sm">
        <div className="relative z-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-3xl font-bold tracking-tight text-transparent">
              {t("title")}
            </h1>
            <p className="mt-2 max-w-xl text-lg text-muted-foreground">{t("subtitle")}</p>
          </div>
          <div className="flex-shrink-0">
            <CustomerFormDialog trigger={<Button>{t("addCustomer")}</Button>} />
          </div>
        </div>
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("title")}
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{totalCustomers}</div>
          </CardContent>
        </Card>
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("creditBalance")}
            </CardTitle>
            <Wallet className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">₹{totalOutstanding}</div>
          </CardContent>
        </Card>
        <Card className="border-primary/5 bg-gradient-to-br from-card to-card/50 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("typeSaleCredit")}
            </CardTitle>
            <UserCheck className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{customersWithCredit}</div>
          </CardContent>
        </Card>
      </div>

      <div className="overflow-hidden rounded-2xl border border-primary/5 bg-card text-card-foreground shadow-sm">
        <div className="flex items-center border-b bg-muted/30 px-6 py-5">
          <Users className="mr-3 h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{t("title")}</h2>
        </div>

        {customers && customers.length > 0 ? (
          <Table>
            <TableHeader className="bg-muted/10">
              <TableRow className="hover:bg-transparent">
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
                      className="-my-1.5 inline-block py-1.5 hover:underline"
                    >
                      {customer.name}
                    </Link>
                  </TableCell>
                  <TableCell>{customer.phone}</TableCell>
                  <TableCell>
                    {customer.credit_balance > 0 ? (
                      <Badge variant="destructive">₹{customer.credit_balance}</Badge>
                    ) : (
                      <span className="text-muted-foreground">₹0</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 bg-muted/10 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-primary/10 bg-primary/10 shadow-inner">
              <Users className="h-10 w-10 text-primary/80" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">{t("noCustomersYet")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
