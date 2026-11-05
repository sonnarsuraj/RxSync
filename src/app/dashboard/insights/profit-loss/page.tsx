import { redirect } from "next/navigation";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { addMonths, currentMonthKeyIST, isMonthKey, monthRangeIST } from "@/lib/month-utils";
import { billFactor, buildPnl, returnLine, saleLine, type Pnl } from "@/lib/profit-loss";
import { loadBatchCosts, loadSaleLines } from "../_money/data";
import { ProfitLossClient } from "./client";

type ReturnRow = {
  sale_return_items: { quantity: number; batch_id: number | null; refund_amount: number; sale_items: { gst_percent: number | null } | null }[];
};

export default async function ProfitLossPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const t = await getTranslations("Insights");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  // Cost data is masked for other roles; a profit page with zeroed costs would show a wildly inflated profit.
  if (!profile || !canViewPurchaseCost(profile.role)) redirect("/dashboard");
  const storeId = profile.store_id;
  const supabase = await createClient();

  const thisMonth = currentMonthKeyIST();
  const month = isMonthKey(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const prevMonth = addMonths(month, -1);

  async function monthPnl(key: string): Promise<Pnl> {
    const { start, end } = monthRangeIST(key);
    const [lines, expRes, retRes] = await Promise.all([
      loadSaleLines(supabase, storeId as number, start.toISOString(), end.toISOString()),
      // Paged: one request returns at most 1,000 rows, so a busy month would otherwise be cut off silently.
      fetchAllRows<{ category: string; amount: number }>((from, to) =>
        supabase
          .from("expenses")
          .select("category, amount")
          .eq("store_id", storeId as number)
          .gte("expense_date", start.toISOString())
          .lt("expense_date", end.toISOString())
          .order("id")
          .range(from, to)
          .returns<{ category: string; amount: number }[]>(),
      ),
      fetchAllRows<ReturnRow>((from, to) =>
        supabase
          .from("sale_returns")
          .select("sale_return_items(quantity, batch_id, refund_amount, sale_items(gst_percent))")
          .eq("store_id", storeId as number)
          .gte("return_date", start.toISOString())
          .lt("return_date", end.toISOString())
          .order("id")
          .range(from, to)
          .returns<ReturnRow[]>(),
      ),
    ]);
    const returnItems = (retRes.data ?? []).flatMap((r) => r.sale_return_items ?? []);
    const batchIds = [...lines.data.map((l) => l.batch_id), ...returnItems.map((r) => r.batch_id)].filter((id): id is number => id !== null);
    const costs = await loadBatchCosts(supabase, batchIds);
    return buildPnl({
      sales: lines.data.map((l) => saleLine(l, l.sales.sale_date, costs, billFactor(l.sales))),
      returns: returnItems.map((r) => returnLine({ ...r, gst_percent: r.sale_items?.gst_percent ?? 0 }, costs)),
      expenses: expRes.data ?? [],
      billCount: new Set(lines.data.map((l) => l.sale_id)).size,
    });
  }

  const [cur, prev] = await Promise.all([monthPnl(month), monthPnl(prevMonth)]);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <PageIntro title={t("profitLossTitle")} description={t("profitLossDesc")} />
      <ProfitLossClient month={month} prevMonth={prevMonth} thisMonth={thisMonth} cur={cur} prev={prev} />
    </div>
  );
}
