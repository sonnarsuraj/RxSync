import Link from "next/link";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslations } from "next-intl/server";
import { Banknote, FileSpreadsheet, Landmark, Truck, type LucideIcon } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { todayKey } from "@/lib/cheques";

const CARDS: Array<{ href: string; key: string; desc: string; icon: LucideIcon }> = [
  { href: "/dashboard/accounts/cash-book", key: "cashBook", desc: "cashBookDesc", icon: Banknote },
  { href: "/dashboard/accounts/cheques", key: "cheques", desc: "chequesDesc", icon: Landmark },
  { href: "/dashboard/accounts/gst-export", key: "gstExport", desc: "gstExportDesc", icon: FileSpreadsheet },
  { href: "/dashboard/accounts/payables", key: "payables", desc: "payablesDesc", icon: Truck },
];

export default async function AccountsPage() {
  const t = await getTranslations("Accounts");
  const profile = await getCurrentProfile();
  let lastDay: { day: string; variance: number } | null = null;
  let dueCheques = 0;
  let payable = 0;
  if (profile?.store_id) {
    const supabase = await createClient();
    const sid = profile.store_id;
    const [{ data: last }, { count }, { data: sups }] = await Promise.all([
      supabase.from("cash_book_days").select("day, variance").eq("store_id", sid).order("day", { ascending: false }).limit(1),
      supabase.from("post_dated_cheques").select("id", { count: "exact", head: true }).eq("store_id", sid).eq("status", "pending").lte("cheque_date", addDays(todayKey(), 7)),
      // Paged: a plain .limit() stops at 1,000 rows, which would understate the total owed.
      fetchAllRows<{ payable_balance: number | string }>((from, to) =>
        supabase.from("suppliers").select("payable_balance").eq("store_id", sid).gt("payable_balance", 0).order("id").range(from, to),
      ),
    ]);
    if (last?.[0]) lastDay = { day: last[0].day, variance: Number(last[0].variance) };
    dueCheques = count ?? 0;
    payable = (sups ?? []).reduce((s, r) => s + Number(r.payable_balance), 0);
  }
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {lastDay ? <span className="rounded-full border border-border px-2.5 py-1 tabular-nums">{t("lastCount", { day: lastDay.day, variance: formatCurrency(lastDay.variance) })}</span> : null}
        <span className="rounded-full border border-border px-2.5 py-1 tabular-nums">{t("dueChequesChip", { count: dueCheques })}</span>
        <span className="rounded-full border border-border px-2.5 py-1 tabular-nums">{t("payableChip", { amount: formatCurrency(payable) })}</span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {CARDS.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="flex h-full flex-col gap-1.5 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="font-medium">{t(c.key)}</span>
              <span className="text-xs text-muted-foreground">{t(c.desc)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
