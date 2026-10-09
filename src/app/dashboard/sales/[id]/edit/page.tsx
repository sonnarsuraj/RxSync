import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Lock } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatYmd, getSaleEditBlock, saleEditDeadline } from "@/lib/sale-edit";
import { EditBillForm, type EditableSale } from "./edit-bill-form";

type SaleRow = {
  id: number;
  store_id: number;
  sale_number: string;
  sale_date: string;
  status: string;
  updated_at: string;
  total: number;
  amount_paid: number;
  discount_amount: number;
  customer_id: number | null;
  prescription_note: string | null;
  customers: { name: string } | null;
  sale_items: {
    id: number;
    medicine_id: number;
    batch_id: number;
    quantity: number;
    free_quantity: number;
    unit_price: number;
    mrp: number;
    discount_percent: number;
    gst_percent: number;
    medicines: { name: string; unit_label: string | null; prescription_required: boolean } | null;
    medicine_batches: { batch_no: string; expiry_date: string; quantity_on_hand: number } | null;
  }[];
};

export default async function EditBillPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const saleId = Number(id);
  if (!Number.isInteger(saleId)) notFound();

  const t = await getTranslations("EditBill");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: sale }, { count: returnCount }] = await Promise.all([
    supabase
      .from("sales")
      .select(`
        id, store_id, sale_number, sale_date, status, updated_at, total, amount_paid, discount_amount,
        customer_id, prescription_note,
        customers (name),
        sale_items (
          id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent,
          medicines (name, unit_label, prescription_required),
          medicine_batches (batch_no, expiry_date, quantity_on_hand)
        )
      `)
      .eq("id", saleId)
      .returns<SaleRow[]>()
      .maybeSingle(),
    supabase.from("sale_returns").select("id", { count: "exact", head: true }).eq("sale_id", saleId),
  ]);

  if (!sale) notFound();

  const invoiceHref = `/dashboard/sales/${sale.id}/invoice`;
  const block = getSaleEditBlock({
    role: profile?.role,
    status: sale.status,
    saleDate: sale.sale_date,
    hasReturns: (returnCount ?? 0) > 0,
  });
  const deadline = saleEditDeadline(sale.sale_date);

  const backLink = (
    <Link
      href={invoiceHref}
      className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
    >
      <ArrowLeft className="h-4 w-4" /> {t("back")}
    </Link>
  );

  if (block) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <PageIntro title={t("title", { billNo: sale.sale_number })} action={backLink} />
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-semibold">{t("blocked.title")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(`blocked.${block}`, { date: formatYmd(deadline) })}
          </p>
        </div>
      </div>
    );
  }

  const editable: EditableSale = {
    id: sale.id,
    storeId: sale.store_id,
    saleNumber: sale.sale_number,
    saleDate: sale.sale_date,
    updatedAt: sale.updated_at,
    total: Number(sale.total),
    amountPaid: Number(sale.amount_paid),
    discountAmount: Number(sale.discount_amount),
    customerId: sale.customer_id,
    customerName: sale.customers?.name ?? null,
    prescriptionNote: sale.prescription_note,
    deadline,
    lines: [...sale.sale_items]
      .sort((a, b) => a.id - b.id)
      .map((item) => ({
        saleItemId: item.id,
        medicineId: item.medicine_id,
        batchId: item.batch_id,
        medicineName: item.medicines?.name ?? "—",
        unitLabel: item.medicines?.unit_label ?? null,
        prescriptionRequired: !!item.medicines?.prescription_required,
        batchNo: item.medicine_batches?.batch_no ?? "—",
        expiryDate: item.medicine_batches?.expiry_date ?? "",
        stockOnHand: item.medicine_batches?.quantity_on_hand ?? 0,
        unitPrice: Number(item.unit_price),
        gstPercent: Number(item.gst_percent),
        mrp: Number(item.mrp),
        quantity: item.quantity,
        freeQuantity: item.free_quantity,
        discountPercent: Number(item.discount_percent),
      })),
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <PageIntro
        title={t("title", { billNo: sale.sale_number })}
        description={t("description")}
        action={backLink}
      />
      <EditBillForm sale={editable} />
    </div>
  );
}
