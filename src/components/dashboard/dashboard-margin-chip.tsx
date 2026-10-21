import { getTranslations } from "next-intl/server";
import { computeLineGst } from "@/lib/gst-calculations";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatCurrency } from "@/lib/utils";

type Line = {
  batch_id: number | null;
  quantity: number;
  free_quantity: number;
  unit_price: number;
  discount_percent: number;
  gst_percent: number;
  sales: { sale_date: string };
};

const CHUNK = 200;

/**
 * Today's estimated gross margin (selling price before GST minus what the stock cost), the same arithmetic as the
 * Gross Profit page. Only rendered for roles that may see purchase prices. Shows nothing rather than a flattering
 * number when any sold batch has no recorded cost, or when there is nothing to measure.
 */
export async function DashboardMarginChip({ storeId, startOfTodayISO }: { storeId: number; startOfTodayISO: string }) {
  const supabase = await createClient();
  const { data: lines, error } = await fetchAllRows((from, to) =>
    supabase
      .from("sale_items")
      .select("id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent, sales!inner(sale_date, status, store_id)")
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", startOfTodayISO)
      .order("id")
      .range(from, to),
  );
  if (error || lines.length === 0) return null;
  const rows = lines as unknown as Line[];

  const batchIds = [...new Set(rows.map((r) => r.batch_id).filter((id): id is number => id !== null))];
  const cost = new Map<number, number>();
  for (let i = 0; i < batchIds.length; i += CHUNK) {
    const { data } = await supabase
      .from("v_medicine_batches")
      .select("id, purchase_price")
      .in("id", batchIds.slice(i, i + CHUNK))
      .returns<{ id: number; purchase_price: number | null }[]>();
    for (const b of data ?? []) if (b.purchase_price !== null) cost.set(b.id, Number(b.purchase_price));
  }
  if (rows.some((r) => r.batch_id === null || !cost.has(r.batch_id))) return null;

  let taxable = 0;
  let cogs = 0;
  for (const r of rows) {
    taxable += computeLineGst(r, r.sales.sale_date).lineTaxable;
    cogs += (r.quantity + r.free_quantity) * (cost.get(r.batch_id as number) ?? 0);
  }
  if (!(taxable > 0)) return null;
  const profit = taxable - cogs;
  const pct = Math.round((profit / taxable) * 1000) / 10;

  const t = await getTranslations("DashboardHome");
  return (
    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums text-muted-foreground">
      {t("margin", { pct, amount: formatCurrency(profit) })}
    </span>
  );
}
