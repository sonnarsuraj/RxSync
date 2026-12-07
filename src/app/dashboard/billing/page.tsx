import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canEditInventory, canSetOpeningBalance, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { PageIntro } from "@/components/page-intro";
import { BillingClient } from "./billing-client";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ repeat?: string; customer?: string; resume?: string }>;
}) {
  const { repeat, customer, resume } = await searchParams;
  const t = await getTranslations("Billing");
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");

  const supabase = await createClient();
  const [{ data: customers }, { data: qrStore }] = await Promise.all([
    // Every customer, not just the first 1000 PostgREST returns per request.
    fetchAllRows((from, to) =>
      supabase.from("customers").select("id, name, phone, credit_balance, credit_limit, allergies, conditions").eq("is_active", true).order("name").order("id").range(from, to),
    ),
    supabase
      .from("stores")
      .select("upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image")
      .eq("id", profile.store_id)
      .maybeSingle<{ upi_vpa: string | null; upi_payee_name: string | null; upi_qr_payload: string | null; upi_qr_signed: boolean; upi_qr_image: string | null }>(),
  ]);
  const paymentQr =
    qrStore && (qrStore.upi_qr_payload || qrStore.upi_qr_image)
      ? {
          payload: qrStore.upi_qr_payload,
          signed: Boolean(qrStore.upi_qr_signed),
          image: qrStore.upi_qr_image,
          vpa: qrStore.upi_vpa,
          payeeName: qrStore.upi_payee_name,
        }
      : null;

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
      {/* On a phone the counter is the page; the intro only takes room from the search box. */}
      <div className="hidden sm:block">
        <PageIntro title={t("title")} description={t("subtitle")} />
      </div>
      <BillingClient
        canAddMedicine={canEditInventory(profile.role)}
        canSetOpeningBalance={canSetOpeningBalance(profile.role)}
        canViewCost={canViewPurchaseCost(profile.role)}
        storeId={profile.store_id}
        storeName={profile.store?.name ?? ""}
        customers={customers ?? []}
        // Only a customer of THIS store: ?customer= is typed in the address bar, so never trust the raw id.
        initialCustomerId={customer && (customers ?? []).some((c) => String(c.id) === customer) ? customer : null}
        repeatSale={repeatSale}
        resumeHeldId={resume && resume.length <= 64 ? resume : null}
        paymentQr={paymentQr}
      />
    </div>
  );
}
