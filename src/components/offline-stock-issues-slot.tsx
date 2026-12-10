import { createClient } from "@/lib/supabase/server";
import {
  OfflineStockIssuesCard,
  type OfflineStockIssueItem,
} from "@/components/offline-stock-issues-card";

export async function OfflineStockIssuesSlot({
  storeId,
  canEdit,
}: {
  storeId: number | null;
  canEdit: boolean;
}) {
  if (!storeId || !canEdit) return null;

  let items: OfflineStockIssueItem[] = [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("sale_stock_issues")
      .select(
        "id, sale_id, short_qty, sales(sale_number), medicines(name), medicine_batches(batch_no)",
      )
      .eq("store_id", storeId)
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<
        {
          id: number;
          sale_id: number;
          short_qty: number;
          sales: { sale_number: string } | null;
          medicines: { name: string } | null;
          medicine_batches: { batch_no: string } | null;
        }[]
      >();

    if (!error && data && data.length > 0) {
      items = data.map((row) => ({
        id: row.id,
        saleId: row.sale_id,
        saleNumber: row.sales?.sale_number ?? `#${row.sale_id}`,
        medicineName: row.medicines?.name ?? "Medicine",
        batchNo: row.medicine_batches?.batch_no ?? "-",
        shortQty: row.short_qty,
      }));
    }
  } catch {
    return null;
  }

  if (items.length === 0) return null;
  return <OfflineStockIssuesCard items={items} />;
}
