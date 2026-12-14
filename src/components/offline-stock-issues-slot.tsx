import { createClient } from "@/lib/supabase/server";
import {
  OfflineStockIssuesCard,
  type OfflineComputerItem,
  type OfflineRefusedBillItem,
  type OfflineStockIssueItem,
} from "@/components/offline-stock-issues-card";

/** Server-side cut-off time (this is a server component, read once per request). */
function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/**
 * Dashboard card "From your shop computers: please check" (owner/pharmacist): offline bills
 * whose stock was already sold, offline bills the server refused, and computers with bills
 * still waiting to send. Renders nothing when all is well (or before the tables exist).
 */
export async function OfflineStockIssuesSlot({
  storeId,
  canEdit,
}: {
  storeId: number | null;
  canEdit: boolean;
}) {
  if (!storeId || !canEdit) return null;

  let stockIssues: OfflineStockIssueItem[] = [];
  let refused: OfflineRefusedBillItem[] = [];
  let computers: OfflineComputerItem[] = [];
  try {
    const supabase = await createClient();
    const [issuesRes, refusedRes, devicesRes] = await Promise.all([
      supabase
        .from("sale_stock_issues")
        .select("id, sale_id, short_qty, sales(sale_number), medicines(name), medicine_batches(batch_no)")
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
        >(),
      supabase
        .from("desktop_refused_bills")
        .select("id, invoice_no, sold_at, payable, reason")
        .eq("store_id", storeId)
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(20)
        .returns<{ id: number; invoice_no: string; sold_at: string; payable: number; reason: string }[]>(),
      supabase
        .from("desktop_devices")
        .select("id, device_no, name, pending_bills, last_seen_at")
        .eq("store_id", storeId)
        .gt("pending_bills", 0)
        // A computer online right now sends its bills within seconds; only stuck ones matter.
        .lt("last_seen_at", minutesAgoIso(10))
        .order("device_no")
        .limit(20)
        .returns<{ id: string; device_no: number; name: string; pending_bills: number; last_seen_at: string }[]>(),
    ]);

    if (!issuesRes.error && issuesRes.data) {
      stockIssues = issuesRes.data.map((row) => ({
        id: row.id,
        saleId: row.sale_id,
        saleNumber: row.sales?.sale_number ?? `#${row.sale_id}`,
        medicineName: row.medicines?.name ?? "Medicine",
        batchNo: row.medicine_batches?.batch_no ?? "-",
        shortQty: row.short_qty,
      }));
    }
    if (!refusedRes.error && refusedRes.data) {
      refused = refusedRes.data.map((r) => ({
        id: r.id,
        invoiceNo: r.invoice_no,
        soldAt: r.sold_at,
        payable: Number(r.payable),
        reason: r.reason,
      }));
    }
    if (!devicesRes.error && devicesRes.data) {
      computers = devicesRes.data.map((d) => ({
        id: d.id,
        deviceNo: d.device_no,
        name: d.name,
        pending: d.pending_bills,
        lastSeenAt: d.last_seen_at,
      }));
    }
  } catch {
    return null;
  }

  if (stockIssues.length === 0 && refused.length === 0 && computers.length === 0) return null;
  return <OfflineStockIssuesCard items={stockIssues} refused={refused} computers={computers} />;
}
