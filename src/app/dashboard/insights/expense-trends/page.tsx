import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canManageExpenses } from "@/lib/auth/get-profile";
import { buildExpenseTrend, windowStartKey, type ExpenseInput } from "@/lib/expense-trends";
import { currentMonthKeyIST, monthRangeIST } from "@/lib/month-utils";
import { PillLinks } from "../_shared/pills";
import { ExpenseTrendsClient } from "./client";

const MONTH_OPTIONS = [6, 12] as const;

export default async function ExpenseTrendsPage({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  const t = await getTranslations("Insights");
  const m = await getTranslations("MoneyInsights");
  const sp = await searchParams;
  const monthCount = (MONTH_OPTIONS as readonly number[]).includes(Number(sp.months)) ? Number(sp.months) : 6;
  const profile = await getCurrentProfile();
  // Expenses are owner/accountant business (same roles that may add them on the Expenses page).
  if (!profile || !canManageExpenses(profile.role)) redirect("/dashboard");
  const storeId = profile.store_id;
  const supabase = await createClient();

  const endKey = currentMonthKeyIST();
  const start = monthRangeIST(windowStartKey(monthCount, endKey)).start.toISOString();
  const end = monthRangeIST(endKey).end.toISOString();
  const res = storeId
    ? await fetchAllRows<ExpenseInput>((from, to) =>
        supabase
          .from("expenses")
          .select("id, category, amount, expense_date")
          .eq("store_id", storeId)
          .gte("expense_date", start)
          .lt("expense_date", end)
          .order("id")
          .range(from, to),
      )
    : { data: [] as ExpenseInput[] };
  const trend = buildExpenseTrend(res.data, monthCount, endKey);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <PageIntro title={t("expenseTrendsTitle")} description={t("expenseTrendsDesc")} />
      <PillLinks
        ariaLabel={m("period")}
        active={String(monthCount)}
        options={MONTH_OPTIONS.map((n) => ({ value: String(n), label: m("lastMonthsN", { count: n }), href: `?months=${n}` }))}
      />
      <ExpenseTrendsClient trend={trend} />
    </div>
  );
}
