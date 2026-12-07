import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { PurchasesClient } from "./purchases-client";
import { ImportPurchaseDialog } from "./import-purchase-dialog";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { Button } from "@/components/ui/button";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";

export default async function PurchasesPage() {
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  let query = supabase
    .from("purchases")
    .select("id, purchase_date, invoice_number, total, supplier_id, suppliers(name)")
    .order("purchase_date", { ascending: false });

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  const { data: purchases } = await query.returns<
    {
      id: number;
      purchase_date: string;
      invoice_number: string | null;
      total: number;
      supplier_id: string | null;
      suppliers: { name: string } | null;
    }[]
  >();

  // Only the people who can record purchases need the lists behind the Excel import.
  let importSuppliers: { id: number; name: string }[] = [];
  let importMedicines: { id: number; name: string; gst_percent: number | null }[] = [];
  if (canEdit && profile?.store_id) {
    const storeId = profile.store_id;
    const [{ data: supplierRows }, medicineRows] = await Promise.all([
      supabase.from("suppliers").select("id, name").eq("store_id", storeId).order("name"),
      fetchAllRows<{ id: number; name: string; gst_percent: number | null }>((from, to) =>
        supabase
          .from("medicines")
          .select("id, name, gst_percent")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("id")
          .range(from, to),
      ),
    ]);
    importSuppliers = (supplierRows ?? []) as { id: number; name: string }[];
    importMedicines = medicineRows.data;
  }

  const totalPurchases = purchases?.length ?? 0;
  const totalSpend = purchases?.reduce((sum, purchase) => sum + purchase.total, 0) ?? 0;
  const thisMonthSpend =
    purchases
      ?.filter((purchase) => {
        const date = new Date(purchase.purchase_date);
        const now = new Date();
        return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
      })
      .reduce((sum, purchase) => sum + purchase.total, 0) ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" render={<Link href="/dashboard/purchases/new?scan=1" />} nativeButton={false}>
                {t("scan.button")}
              </Button>
              <ImportPurchaseDialog
                suppliers={importSuppliers}
                medicines={importMedicines}
                trigger={<Button variant="outline">{t("import.button")}</Button>}
              />
              <Button render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
                {t("newPurchase")}
              </Button>
            </div>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <MetricCard
          label={t("title")}
          value={totalPurchases}
          hint={t("metricPurchasesHint")}
        />
        <MetricCard
          label={t("total")}
          value={formatCurrency(totalSpend)}
          hint={t("metricTotalSpendHint")}
        />
        <MetricCard
          label={t("thisMonth")}
          value={formatCurrency(thisMonthSpend)}
          hint={t("metricMonthSpendHint")}
        />
      </div>

      <PurchasesClient purchases={purchases ?? []} canEdit={canEdit} />
    </div>
  );
}
