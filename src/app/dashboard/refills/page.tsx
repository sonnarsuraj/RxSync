import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { buildRefillList, todayKeyIST } from "@/lib/refill";
import { loadRefillLines } from "@/lib/refill-loader";
import { createClient } from "@/lib/supabase/server";
import { RefillsClient } from "./refills-client";

/**
 * Customers who buy the same medicine on a regular cycle and are due again: built purely from completed bills
 * that had a customer picked, so it needs no extra data entry. The reminder itself is a one-tap WhatsApp message
 * the pharmacist sends (no WhatsApp Business API, no cost).
 */
export default async function RefillsPage() {
  const t = await getTranslations("Refills");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  // Say so, instead of showing a calm "no refills due" when the bills could not be read.
  const { lines, failed: loadFailed } = profile?.store_id
    ? await loadRefillLines(supabase, profile.store_id)
    : { lines: [], failed: false };

  const customers = buildRefillList(lines, todayKeyIST());

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <RefillsClient customers={customers} loadFailed={loadFailed} storeId={profile?.store_id ?? 0} storeName={profile?.store?.name ?? ""} />
    </div>
  );
}
