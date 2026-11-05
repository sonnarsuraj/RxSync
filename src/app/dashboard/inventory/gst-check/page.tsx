import { redirect } from "next/navigation";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { canEditInventory, getCurrentProfile } from "@/lib/auth/get-profile";
import { suggestGstRate } from "@/lib/gst-suggest";
import { GstCheckClient, type GstCheckRow } from "./gst-check-client";

/**
 * Finds medicines whose stored GST rate probably doesn't match what they are: the usual cause is a
 * bulk import from a file with no GST column, which used to save every row at 0%. Bills take the
 * rate stored on the medicine, so a wrong 0% means GST is silently missing from every bill.
 * Owner/pharmacist only (it changes tax on future bills).
 */
export default async function GstCheckPage() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) redirect("/dashboard/inventory");

  const t = await getTranslations("GstCheck");
  const supabase = await createClient();
  const { data } = await fetchAllRows<{ id: number; name: string; company: string | null; hsn_code: string | null; gst_percent: number }>((from, to) =>
    supabase
      .from("medicines")
      .select("id, name, company, hsn_code, gst_percent")
      .eq("is_active", true)
      .eq("store_id", profile.store_id as number)
      .order("name")
      .order("id")
      .range(from, to)
      .returns<{ id: number; name: string; company: string | null; hsn_code: string | null; gst_percent: number }[]>(),
  );

  const all = data ?? [];
  const counts = { total: all.length, zero: 0, five: 0, eighteen: 0 };
  const rows: GstCheckRow[] = [];
  for (const m of all) {
    const rate = Number(m.gst_percent);
    if (rate === 0) counts.zero++;
    else if (rate === 5) counts.five++;
    else if (rate === 18) counts.eighteen++;
    const suggested = suggestGstRate(m.hsn_code)?.rate ?? null;
    // Worth a look: it disagrees with what its HSN says, or it is 0% and nothing says why.
    if ((suggested !== null && rate !== suggested) || (suggested === null && rate === 0)) {
      rows.push({ id: m.id, name: m.name, company: m.company, hsn: m.hsn_code, rate, suggested });
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
      />
      <GstCheckClient rows={rows} counts={counts} />
    </div>
  );

}
