import { getTranslations } from "next-intl/server";
import { Stethoscope } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getStartOfTodayIST } from "@/lib/date-utils";
import { aggregateDoctors, frequentDoctors, type DoctorSale, type DoctorSaleItem } from "@/lib/doctors";
import { formatCurrency, formatDate } from "@/lib/utils";
import { CsvButton } from "../_shared/csv-button";
import { PillLinks } from "../_shared/pills";
import { EmptyState } from "../_shared/empty-state";
import { fetchAllParallel } from "../_shared/fetch";

const DAY_OPTIONS = [30, 90, 365] as const;

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const t = await getTranslations("Insights");
  const m = await getTranslations("MoneyInsights");
  const sp = await searchParams;
  const days = (DAY_OPTIONS as readonly number[]).includes(Number(sp.days)) ? Number(sp.days) : 90;
  const profile = await getCurrentProfile();
  const storeId = profile?.store_id ?? null;
  const intro = <PageIntro title={t("doctorsTitle")} description={t("doctorsDesc")} />;
  if (!storeId) {
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
        {intro}
        <EmptyState icon={<Stethoscope className="size-5" />} title={m("noStore")} />
      </div>
    );
  }
  const supabase = await createClient();
  const start = new Date(getStartOfTodayIST().getTime() - (days - 1) * 86_400_000).toISOString();

  const salesRes = await fetchAllRows<DoctorSale>((from, to) =>
    supabase
      .from("sales")
      .select("id, sale_date, total, doctor_name, doctor_reg_no")
      .eq("store_id", storeId)
      .eq("status", "completed")
      .not("doctor_name", "is", null)
      .gte("sale_date", start)
      .order("id")
      .range(from, to),
  );
  const sales = salesRes.data.filter((s) => (s.doctor_name ?? "").trim() !== "");

  const itemBase = (opts?: { count: "exact"; head: true }) =>
    supabase
      .from("sale_items")
      .select(opts ? "id, sales!inner(store_id, status, doctor_name, sale_date)" : "id, sale_id, quantity, medicines(name), sales!inner(store_id, status, doctor_name, sale_date)", opts)
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .not("sales.doctor_name", "is", null)
      .gte("sales.sale_date", start);
  const itemsRes = sales.length
    ? await fetchAllParallel<{ sale_id: number; quantity: number; medicines: { name: string } | null }>(
        () => itemBase({ count: "exact", head: true }) as never,
        (from, to) => itemBase().order("id").range(from, to) as never,
      )
    : { data: [], error: null };
  const items: DoctorSaleItem[] = itemsRes.data.map((i) => ({ sale_id: i.sale_id, medicine_name: i.medicines?.name ?? "?", quantity: i.quantity }));

  const rows = aggregateDoctors(sales, items);
  const frequent = frequentDoctors(sales, 8);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      {intro}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PillLinks
          ariaLabel={m("period")}
          active={String(days)}
          options={DAY_OPTIONS.map((d) => ({ value: String(d), label: d === 365 ? m("lastYear") : m("lastDays", { count: d }), href: `?days=${d}` }))}
        />
        <CsvButton
          filename={`doctors-${days}d.csv`}
          header={[m("doctor"), m("regNo"), m("bills"), m("revenue"), m("topMedicines"), m("lastPrescribed")]}
          rows={rows.map((r) => [r.name, r.regNo ?? "", r.bills, r.revenue.toFixed(2), r.topMedicines.map((x) => x.name).join("; "), r.lastDate.slice(0, 10)])}
          label={m("csv")}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Stethoscope className="size-5" />} title={m("noDoctors")} hint={m("noDoctorsHint")} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MetricCard label={m("doctors")} value={String(rows.length)} />
            <MetricCard label={m("rxBills")} value={String(sales.length)} />
            <MetricCard label={m("revenue")} value={formatCurrency(totalRevenue)} hint={m("billTotals")} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{m("frequentDoctors")}</CardTitle>
              <p className="text-xs text-muted-foreground">{m("frequentHint")}</p>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-wrap gap-2">
                {frequent.map((d) => (
                  <li key={d.name} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm">
                    <span className="font-medium">{d.name}</span>
                    <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{m("billsCount", { count: d.bills })}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{m("doctor")}</TableHead>
                    <TableHead className="text-right">{m("bills")}</TableHead>
                    <TableHead className="text-right">{m("revenue")}</TableHead>
                    <TableHead className="hidden lg:table-cell">{m("topMedicines")}</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">{m("lastPrescribed")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.key}>
                      <TableCell className="max-w-[12rem] font-medium sm:max-w-none">
                        <span className="block truncate">{r.name}</span>
                        <span className="block truncate text-[0.6875rem] font-normal text-muted-foreground">
                          {r.regNo ? `${m("regNo")}: ${r.regNo}` : m("noRegNo")}
                        </span>
                        <span className="mt-0.5 block truncate text-[0.6875rem] font-normal text-muted-foreground lg:hidden">
                          {r.topMedicines.map((x) => x.name).join(", ")}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.bills}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(r.revenue)}</TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        {r.topMedicines.map((x) => (
                          <span key={x.name} className="mr-1.5 inline-flex whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs">
                            {x.name} <span className="ml-1 tabular-nums text-muted-foreground">×{x.units}</span>
                          </span>
                        ))}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-right text-sm sm:table-cell">{formatDate(r.lastDate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
