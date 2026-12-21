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
import { cn, formatCurrency, formatOptionalText } from "@/lib/utils";

const PAGE_SIZE = 25;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; show?: string; sort?: string; due?: string }>;
}) {
  const { q, page: pageParam, show, sort, due } = await searchParams;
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

  // Sort and "only with balance" apply to the list only; the boxes above keep counting every customer.
  const byBalance = sort === "balance";
  const onlyDue = due === "1";
  const listed = (customers ?? []).filter((c) => !onlyDue || c.credit_balance > 0);
  if (byBalance) listed.sort((a, b) => b.credit_balance - a.credit_balance);
  const totalPages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
  const pagedCustomers = listed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const listHref = (next: { byBalance: boolean; onlyDue: boolean; page?: number }) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (showInactive) params.set("show", "inactive");
    if (next.byBalance) params.set("sort", "balance");
    if (next.onlyDue) params.set("due", "1");
    if (next.page) params.set("page", String(next.page));
    return `/dashboard/customers?${params.toString()}`;
  };
  const hrefForPage = (targetPage: number) => listHref({ byBalance, onlyDue, page: targetPage });
  const chip = (on: boolean) => cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium pointer-coarse:h-10", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted");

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

      {/* Sized by the space the page really has, not the screen: a tablet's sidebar takes a third of it. */}
      <div className="@container">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 @[30rem]:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalCustomers}
          hint={t("metricCustomersHint")}
        />
        <MetricCard
          label={t("creditBalance")}
          value={<span className="@[30rem]:text-base @[40rem]:text-[1.375rem]">{formatCurrency(totalOutstanding).replace(/\.00$/, "")}</span>}
          hint={t("metricCreditHint")}
          tone="warning"
          className="order-first col-span-2 @[30rem]:order-none @[30rem]:col-span-1"
        />
        <MetricCard
          label={t("typeSaleCredit")}
          value={customersWithCredit}
          hint={t("metricCreditCustomersHint")}
        />
      </div>
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <CardTitle className="text-base">{showInactive ? t("inactiveCustomers") : t("title")}</CardTitle>
            <Link
              href={showInactive ? "/dashboard/customers" : "/dashboard/customers?show=inactive"}
              className="text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {showInactive ? t("showActive") : t("showInactive")}
            </Link>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 @3xl/card-header:w-auto">
            <PaginationBar
              page={page}
              totalPages={totalPages}
              totalItems={listed.length}
              pageSize={PAGE_SIZE}
              prevHref={hrefForPage(page - 1)}
              nextHref={hrefForPage(page + 1)}
              itemLabel="customers"
            />
            <div className="w-full @3xl/card-header:w-80">
              <CustomerSearch initialQuery={q ?? ""} />
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2">
            <Link href={listHref({ byBalance: !byBalance, onlyDue })} aria-current={byBalance ? "true" : undefined} className={chip(byBalance)}>
              {t("sortHighestBalance")}
            </Link>
            <Link href={listHref({ byBalance, onlyDue: !onlyDue })} aria-current={onlyDue ? "true" : undefined} className={chip(onlyDue)}>
              {t("onlyWithBalance")}
            </Link>
          </div>
        </CardHeader>
        <CardContent className="@container/list px-0">
          {listed.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("name")}</TableHead>
                    <TableHead className="hidden @xl/list:table-cell">{t("phone")}</TableHead>
                    <TableHead>{t("creditBalance")}</TableHead>
                    <TableHead className="w-12 @2xl/list:w-[9.375rem]"></TableHead>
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
                          <a href={`tel:${customer.phone}`} className="-mb-2 block py-2 text-xs font-normal text-muted-foreground @xl/list:hidden">
                            {customer.phone}
                          </a>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden @xl/list:table-cell">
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
                            <Button variant="outline" size="sm" className="h-9 w-9 gap-2 px-0 @2xl/list:h-8 @2xl/list:w-auto @2xl/list:px-3" aria-label={t("recordPayment")} title={t("recordPayment")}>
                              <Banknote className="h-3.5 w-3.5" />
                              <span className="hidden @2xl/list:inline">{t("recordPayment")}</span>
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
                {q ? "No customers match your search." : onlyDue ? t("nobodyOwes") : t("noCustomersYet")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
