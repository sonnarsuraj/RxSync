import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { buildRefillList, isoDaysAgo, todayKeyIST, type SaleLine } from "@/lib/refill";
import { createClient } from "@/lib/supabase/server";
import { RefillsClient } from "./refills-client";

// Six months of bills is enough to see a monthly or bi-monthly rhythm; older history just adds weight.
const LOOKBACK_DAYS = 180;
// PostgREST returns at most 1000 rows a request, so read in pages. Newest first with a hard stop, so a very busy
// store loses its OLDEST lines (a cycle needs two purchases) and never the latest purchase date.
const PAGE = 1000;
const MAX_PAGES = 25;

type Row = {
  medicine_id: number;
  medicines: { name: string } | null;
  sales: {
    sale_date: string;
    customer_id: number;
    customers: { id: number; name: string; phone: string | null } | null;
  } | null;
};

/**
 * Customers who buy the same medicine on a regular cycle and are due again: built purely from completed bills
 * that had a customer picked, so it needs no extra data entry. The reminder itself is a one-tap WhatsApp message
 * the pharmacist sends (no WhatsApp Business API, no cost).
 */
export default async function RefillsPage() {
  const t = await getTranslations("Refills");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const lines: SaleLine[] = [];
  let loadFailed = false;
  if (profile?.store_id) {
    const cutoff = isoDaysAgo(LOOKBACK_DAYS);
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await supabase
        .from("sale_items")
        .select(
          "medicine_id, medicines(name), sales!inner(sale_date, customer_id, status, store_id, customers!inner(id, name, phone))",
        )
        .eq("sales.store_id", profile.store_id)
        .eq("sales.status", "completed")
        .gte("sales.sale_date", cutoff)
        .not("sales.customer_id", "is", null)
        .order("id", { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1)
        .returns<Row[]>();
      // Say so, instead of showing a calm "no refills due" when the bills could not be read.
      if (error) {
        loadFailed = true;
        break;
      }
      const rows = data ?? [];
      for (const row of rows) {
        if (!row.sales?.customers || !row.medicines) continue;
        lines.push({
          customerId: row.sales.customers.id,
          customerName: row.sales.customers.name,
          phone: row.sales.customers.phone,
          medicineId: row.medicine_id,
          medicineName: row.medicines.name,
          saleDate: row.sales.sale_date,
        });
      }
      if (rows.length < PAGE) break;
    }
  }

  const customers = buildRefillList(lines, todayKeyIST());

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <RefillsClient customers={customers} loadFailed={loadFailed} storeId={profile?.store_id ?? 0} storeName={profile?.store?.name ?? ""} />
    </div>
  );
}
