import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { getCurrentProfile, canEditInventory, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { OPENING_STOCK_MAX_ROWS } from "@/lib/opening-stock";
import { OpeningStockClient, type UnstockedMedicine } from "./opening-stock-client";

type Row = {
  id: number;
  name: string;
  company: string | null;
  unit_label: string | null;
  selling_price: number | string | null;
  medicine_batches: { quantity_on_hand: number }[] | null;
};

export default async function OpeningStockPage() {
  const t = await getTranslations("OpeningStock");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");
  if (!canEditInventory(profile.role)) redirect("/dashboard/inventory");
  const storeId = profile.store_id;
  const supabase = await createClient();

  const { data, error } = await fetchAllRows<Row>((from, to) =>
    supabase
      .from("medicines")
      .select("id, name, company, unit_label, selling_price, medicine_batches(quantity_on_hand)")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("id")
      .range(from, to),
  );

  const unstocked = data
    .filter((m) => (m.medicine_batches ?? []).reduce((s, b) => s + Number(b.quantity_on_hand), 0) <= 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown: UnstockedMedicine[] = unstocked.slice(0, OPENING_STOCK_MAX_ROWS).map((m) => ({
    id: m.id,
    name: m.name,
    company: m.company,
    unit: m.unit_label || "unit",
    price: Number(m.selling_price ?? 0),
  }));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <PageIntro title={t("title")} description={t("subtitle")} />

      {error ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p>
      ) : data.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-6">
          <p className="text-sm text-muted-foreground">{t("noMedicines")}</p>
          <Button render={<Link href="/dashboard/inventory" />} nativeButton={false}>
            {t("goAddMedicines")}
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-6">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="size-5 text-primary" aria-hidden />
            {t("allStocked")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button render={<Link href="/dashboard/billing" />} nativeButton={false}>
              {t("startBilling")}
            </Button>
            <Button variant="outline" render={<Link href="/dashboard/inventory" />} nativeButton={false}>
              {t("backToInventory")}
            </Button>
          </div>
        </div>
      ) : (
        <OpeningStockClient medicines={shown} totalUnstocked={unstocked.length} canSetCost={canViewPurchaseCost(profile.role)} storeId={storeId} />
      )}
    </div>
  );
}
