import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { PageIntro } from "@/components/page-intro";
import { BillingClient } from "./billing-client";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ repeat?: string }>;
}) {
  const { repeat } = await searchParams;
  const t = await getTranslations("Billing");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");

  const supabase = await createClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("is_active", true)
    .order("name");

  // "Repeat bill" from a customer's history: pass the old bill's medicines
  // and quantities only. BillingClient re-prices them at today's selling
  // price on today's FEFO batch; nothing from the old sale is trusted.
  let repeatSale: { saleNumber: string; customerId: number | null; items: { medicineId: number; quantity: number }[] } | null = null;
  const repeatId = Number(repeat);
  if (Number.isInteger(repeatId) && repeatId > 0) {
    const { data: sale } = await supabase
      .from("sales")
      .select("sale_number, customer_id, sale_items(medicine_id, quantity)")
      .eq("id", repeatId)
      .eq("store_id", profile.store_id)
      .maybeSingle();
    if (sale) {
      const qtyByMedicine = new Map<number, number>();
      for (const item of (sale.sale_items ?? []) as { medicine_id: number; quantity: number }[]) {
        qtyByMedicine.set(item.medicine_id, (qtyByMedicine.get(item.medicine_id) ?? 0) + item.quantity);
      }
      repeatSale = {
        saleNumber: sale.sale_number,
        customerId: sale.customer_id,
        items: [...qtyByMedicine].map(([medicineId, quantity]) => ({ medicineId, quantity })),
      };
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <BillingClient storeId={profile.store_id} customers={customers ?? []} repeatSale={repeatSale} />
    </div>
  );
}
