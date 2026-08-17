import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { ExpensesClient } from "./expenses-client";
import { CATEGORY_LABELS, type ExpenseRecord } from "./expense-form-dialog";
import { ReceiptText, Banknote, QrCode, PieChart } from "lucide-react";

export default async function ExpensesPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let query = supabase
    .from("expenses")
    .select("id, title, category, amount, payment_mode, expense_date, note")
    .order("expense_date", { ascending: false });

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  const { data: expensesData } = await query.returns<ExpenseRecord[]>();
  const expenses = expensesData || [];

  const totalExpenses = expenses.reduce((acc, curr) => acc + Number(curr.amount), 0);
  const cashExpenses = expenses
    .filter((e) => e.payment_mode === "cash")
    .reduce((acc, curr) => acc + Number(curr.amount), 0);
  const upiBankExpenses = expenses
    .filter((e) => e.payment_mode === "upi" || e.payment_mode === "card")
    .reduce((acc, curr) => acc + Number(curr.amount), 0);

  // Find top expense category
  const categoryTotals: Record<string, number> = {};
  for (const e of expenses) {
    categoryTotals[e.category] = (categoryTotals[e.category] || 0) + Number(e.amount);
  }
  let topCatKey = "";
  let topCatAmount = 0;
  for (const [k, v] of Object.entries(categoryTotals)) {
    if (v > topCatAmount) {
      topCatAmount = v;
      topCatKey = k;
    }
  }
  const topCatLabel = topCatKey
    ? (CATEGORY_LABELS as any)[topCatKey]?.en || topCatKey
    : "None";

  const canManage = profile?.role === "owner" || profile?.role === "pharmacist" || profile?.role === "accountant" || profile?.role === "staff" || profile?.role === "platform_admin";

  return (
    <div className="space-y-6">
      <PageIntro
        title="Store Expenses (दुकान खर्च)"
        description="Track daily running costs — Rent, Staff Salary, Light bills, Tea & Transport to see your exact Net Profit."
      />

      {/* Metric summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Operating Expenses"
          value={`₹${totalExpenses.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          hint={`${expenses.length} total entries recorded`}
          tone="destructive"
        />
        <MetricCard
          label="Cash Expenses (Paid from Counter)"
          value={`₹${cashExpenses.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          hint="Deducted from daily drawer cash"
        />
        <MetricCard
          label="UPI & Bank Payments"
          value={`₹${upiBankExpenses.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          hint="Online / Bank transfers"
        />
        <MetricCard
          label="Top Expense Head"
          value={topCatLabel}
          hint={topCatAmount > 0 ? `₹${topCatAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })} total` : "No expenses yet"}
        />
      </div>

      <ExpensesClient expenses={expenses} canManage={canManage} />
    </div>
  );
}
