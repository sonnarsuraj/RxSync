import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const days = searchParams.days ? parseInt(searchParams.days as string, 10) : 7;
  const validDays = isNaN(days) || days <= 0 ? 7 : days;

  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (validDays - 1));
  startDate.setHours(0, 0, 0, 0);

  const [{ data: lowStock }, { data: expiring }, { data: recentSales }] = await Promise.all([
    supabase
      .from("v_low_stock")
      .select("medicine_id, name, unit_label, reorder_level, total_quantity_on_hand")
      .order("total_quantity_on_hand"),
    supabase
      .from("v_expiring_batches")
      .select("batch_id, medicine_name, batch_no, expiry_date, quantity_on_hand, days_to_expiry")
      .lte("days_to_expiry", 90)
      .order("days_to_expiry"),
    supabase
      .from("sales")
      .select("id, sale_number, sale_date, total, payment_mode, customers(name)")
      .eq("status", "completed")
      .gte("sale_date", startDate.toISOString())
      .order("sale_date", { ascending: false }),
  ]);

  const salesByDay = new Map<string, number>();
  for (let index = 0; index < validDays; index += 1) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + index);
    salesByDay.set(date.toDateString(), 0);
  }
  
  let totalSales = 0;
  let totalOrders = 0;

  for (const sale of recentSales ?? []) {
    const key = new Date(sale.sale_date).toDateString();
    const amount = Number(sale.total);
    salesByDay.set(key, (salesByDay.get(key) ?? 0) + amount);
    totalSales += amount;
    totalOrders += 1;
  }

  const salesData = Array.from(salesByDay.entries()).map(([date, total]) => ({
    date,
    label: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    total,
  }));

  const invoices = (recentSales ?? []).map(sale => ({
    id: sale.id,
    sale_number: sale.sale_number,
    sale_date: sale.sale_date,
    total: sale.total,
    payment_mode: sale.payment_mode,
    customer_name: sale.customers ? (sale.customers as any).name : null,
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title={t("title")} description={t("subtitle")} />

      <ReportsClient 
        days={validDays}
        salesData={salesData}
        totalSales={totalSales}
        totalOrders={totalOrders}
        lowStock={lowStock ?? []}
        expiring={expiring ?? []}
        invoices={invoices}
      />
    </div>
  );
}
