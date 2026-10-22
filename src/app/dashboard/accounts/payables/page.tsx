import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { canWriteAccounts } from "@/lib/accounts-access";
import { buildPayables, payableTotals } from "@/lib/payables";
import type { LedgerRow } from "@/lib/ageing";
import { PayablesClient } from "./client";

type SupplierRow = { id: number; name: string; phone: string | null; payable_balance: number; credit_days: number | null };

export default async function PayablesPage() {
  const t = await getTranslations("Accounts");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return <PageIntro title={t("payables")} description={t("loadFailed")} />;
  const storeId = profile.store_id;
  const supabase = await createClient();

  const sup = await fetchAllRows<SupplierRow>((from, to) =>
    supabase.from("suppliers").select("id, name, phone, payable_balance, credit_days").eq("store_id", storeId).gt("payable_balance", 0).order("id").range(from, to),
  );
  const ids = sup.data.map((s) => s.id);
  const ledgerBy = new Map<number, LedgerRow[]>();
  const lastBy = new Map<number, string>();
  let loadError = sup.error;
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const [led, pur] = await Promise.all([
      fetchAllRows<LedgerRow & { supplier_id: number }>((from, to) =>
        supabase.from("supplier_payable_transactions").select("id, supplier_id, amount, created_at").eq("store_id", storeId).in("supplier_id", chunk).order("id").range(from, to),
      ),
      fetchAllRows<{ supplier_id: number; purchase_date: string }>((from, to) =>
        supabase.from("purchases").select("supplier_id, purchase_date").eq("store_id", storeId).in("supplier_id", chunk).order("id").range(from, to),
      ),
    ]);
    loadError = loadError ?? led.error ?? pur.error;
    for (const r of led.data) {
      const arr = ledgerBy.get(r.supplier_id) ?? [];
      arr.push(r);
      ledgerBy.set(r.supplier_id, arr);
    }
    for (const p of pur.data) if (!lastBy.has(p.supplier_id) || p.purchase_date > (lastBy.get(p.supplier_id) as string)) lastBy.set(p.supplier_id, p.purchase_date);
  }

  const rows = buildPayables(
    sup.data.map((s) => ({ ...s, lastPurchaseDate: lastBy.get(s.id) ?? null, ledger: ledgerBy.get(s.id) ?? [] })),
    new Date(),
  );
  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("payables")} description={t("payablesDesc")} />
      {loadError ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <PayablesClient rows={rows} totals={payableTotals(rows)} canWrite={canWriteAccounts(profile.role)} storeName={profile.store?.name ?? ""} />
    </div>
  );
}
