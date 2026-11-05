import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NewPurchaseForm, type EditingPurchase } from "../../new-purchase-form";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { computePurchaseCostStats } from "@/lib/utils";

export default async function EditPurchasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const purchaseId = Number(id);
  const t = await getTranslations("Purchases");
  const profile = await getCurrentProfile();
  if (!profile || !canEditInventory(profile.role)) {
    redirect("/dashboard/purchases");
  }

  const supabase = await createClient();
  const [{ data: suppliers }, { data: medicines }, { data: purchase }, { data: items }, { data: purchaseCostHistory }] =
    await Promise.all([
      supabase.from("suppliers").select("id, name").order("name"),
      supabase
        .from("medicines")
        .select("id, name, unit_label, gst_percent, secondary_pack_size, secondary_unit_label, barcode")
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("purchases")
        .select("id, supplier_id, invoice_number, purchase_date, amount_paid, is_gst_inclusive")
        .eq("id", purchaseId)
        .maybeSingle(),
      supabase
        .from("purchase_items")
        .select("id, medicine_id, quantity, free_quantity, mrp, discount_percent, scheme_percent, unit_cost, gst_percent, medicine_batches(batch_no, expiry_date)")
        .eq("purchase_id", purchaseId)
        .returns<
          {
            id: number;
            medicine_id: number;
            quantity: number;
            free_quantity: number;
            mrp: number;
            discount_percent: number;
            scheme_percent: number;
            unit_cost: number;
            gst_percent: number;
            medicine_batches: { batch_no: string; expiry_date: string } | null;
          }[]
        >(),
      // Excludes this purchase's own lines so editing a possibly-wrong cost
      // doesn't get compared against itself.
      supabase.from("purchase_items").select("medicine_id, unit_cost").neq("purchase_id", purchaseId),
    ]);

  if (!purchase) notFound();

  // How it was paid, read on its own so this page still opens before the payment_mode column exists.
  const { data: modeRow } = await supabase.from("purchases").select("payment_mode").eq("id", purchaseId).maybeSingle<{ payment_mode: string | null }>();
  const paymentMode = modeRow?.payment_mode ?? null;

  const purchaseCostStats = computePurchaseCostStats(purchaseCostHistory ?? []);
  const medicinesWithCostStats = (medicines ?? []).map((medicine) => {
    const stats = purchaseCostStats.get(medicine.id);
    return {
      ...medicine,
      avgPurchaseCost: stats?.avg ?? null,
      purchaseCostStddev: stats?.stddev ?? null,
      purchaseCostSampleCount: stats?.count ?? 0,
    };
  });

  const editingPurchase: EditingPurchase = {
    id: purchase.id,
    supplierId: String(purchase.supplier_id),
    invoiceNumber: purchase.invoice_number ?? "",
    purchaseDate: purchase.purchase_date,
    amountPaid: String(purchase.amount_paid),
    paymentMode,
    isGstInclusive: purchase.is_gst_inclusive,
    items: (items ?? []).map((item) => ({
      key: String(item.id),
      medicineId: String(item.medicine_id),
      batchNo: item.medicine_batches?.batch_no ?? "",
      expiryDate: item.medicine_batches?.expiry_date ?? "",
      quantity: String(item.quantity),
      freeQuantity: String(item.free_quantity),
      mrp: String(item.mrp),
      discountPercent: String(item.discount_percent),
      schemePercent: String(item.scheme_percent),
      unitCost: String(item.unit_cost),
      gstPercent: String(item.gst_percent),
    })),
  };

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <PageIntro
        title={t("editPurchaseTitle")}
        description={t("editPurchaseSubtitle")}
      />
      <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
        <NewPurchaseForm
          suppliers={suppliers ?? []}
          medicines={medicinesWithCostStats}
          editingPurchase={editingPurchase}
        />
      </div>
    </div>
  );
}
