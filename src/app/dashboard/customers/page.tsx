import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Users, Banknote, Upload } from "lucide-react";
import { CustomerFormDialog } from "./customer-form-dialog";
import { CustomerSearch } from "./customer-search";
import { CustomersPlusNav } from "./customers-plus-nav";
import { RecordPaymentDialog } from "./record-payment-dialog";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/ui/pagination-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatCurrency, formatOptionalText } from "@/lib/utils";

const PAGE_SIZE = 25;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; show?: string }>;
}) {
  const { q, page: pageParam, show } = await searchParams;
  // Deactivated customers are hidden by default; ?show=inactive lists only them.
  const showInactive = show === "inactive";
  const t = await getTranslations("Customers");
  const tOb = await getTranslations("OpeningBalances");
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  // Owner / pharmacist / accountant can bring a customer's old udhaar over (second step of Add Customer, bulk import).
  const canSetBalance = !!profile && canSetOpeningBalance(profile.role);
  // Read page by page: PostgREST caps one request at 1000 rows, and a store that imported its old register can
  // easily have more customers than that.
  const { data: customers } = await fetchAllRows((from, to) => {
    let query = supabase
      .from("customers")
      .select("id, name, phone, credit_balance, is_active")
      .eq("is_active", !showInactive)
      .order("name")
      .order("id");
    if (profile?.store_id) query = query.eq("store_id", profile.store_id);
    if (q) {
      const term = q.replace(/[,()%*\\"']/g, " ").trim();
      if (term) query = query.or(`name.ilike."%${term}%",phone.ilike."%${term}%"`);
    }
    return query.range(from, to);
  });

  const totalCustomers = customers?.length ?? 0;
  const totalOutstanding =
    customers?.reduce(
      (sum, customer) => sum + (customer.credit_balance > 0 ? customer.credit_balance : 0),
      0,
    ) ?? 0;
  const customersWithCredit = customers?.filter((customer) => customer.credit_balance > 0).length ?? 0;

  const totalPages = Math.max(1, Math.ceil(totalCustomers / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
  const pagedCustomers = customers?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) ?? [];
  const hrefForPage = (targetPage: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (showInactive) params.set("show", "inactive");
    params.set("page", String(targetPage));
    return `/dashboard/customers?${params.toString()}`;
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          <>
            {canSetBalance ? (
              <>
                <Button variant="ghost" render={<Link href="/dashboard/customers/opening-balances" />} nativeButton={false}>
                  {tOb("linkCustomer")}
                </Button>
                <Button variant="outline" render={<Link href="/dashboard/customers/import" />} nativeButton={false}>
                  <Upload className="h-4 w-4" />
                  {t("importCustomers")}
                </Button>
              </>
            ) : null}
            <CustomerFormDialog allowOpeningBalance={canSetBalance} trigger={<Button>{t("addCustomer")}</Button>} />
          </>
        }
      />

      <CustomersPlusNav />

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <MetricCard
          label={t("title")}
          value={totalCustomers}
          hint={t("metricCustomersHint")}
        />
        <MetricCard
          label={t("creditBalance")}
          value={formatCurrency(totalOutstanding).replace(/\.00$/, "")}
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
          <div className="flex items-center gap-3">
            <CardTitle className="text-base">{showInactive ? t("inactiveCustomers") : t("title")}</CardTitle>
            <Link
              href={showInactive ? "/dashboard/customers" : "/dashboard/customers?show=inactive"}
              className="text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {showInactive ? t("showActive") : t("showInactive")}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <PaginationBar
              page={page}
              totalPages={totalPages}
              totalItems={totalCustomers}
              pageSize={PAGE_SIZE}
              prevHref={hrefForPage(page - 1)}
              nextHref={hrefForPage(page + 1)}
              itemLabel="customers"
            />
            <div className="w-full sm:w-80">
              <CustomerSearch initialQuery={q ?? ""} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {customers && customers.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("name")}</TableHead>
                    <TableHead className="hidden sm:table-cell">{t("phone")}</TableHead>
                    <TableHead>{t("creditBalance")}</TableHead>
                    <TableHead className="w-12 sm:w-[9.375rem]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedCustomers.map((customer) => (
                    <TableRow key={customer.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/dashboard/customers/${customer.id}`}
                          className="-my-2.5 inline-block py-2.5 hover:text-primary hover:underline"
                        >
                          {customer.name}
                        </Link>
                        {customer.phone ? (
                          <a href={`tel:${customer.phone}`} className="-mb-2 block py-2 text-xs font-normal text-muted-foreground sm:hidden">
                            {customer.phone}
                          </a>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {customer.phone ? (
                          <a
                            href={`tel:${customer.phone}`}
                            className="hover:text-primary hover:underline"
                          >
                            {customer.phone}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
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
                            <Button variant="outline" size="sm" className="h-9 gap-2 max-sm:w-9 max-sm:px-0 sm:h-8" aria-label={t("recordPayment")} title={t("recordPayment")}>
                              <Banknote className="h-3.5 w-3.5" />
                              <span className="max-sm:hidden">{t("recordPayment")}</span>
                            </Button>
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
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
