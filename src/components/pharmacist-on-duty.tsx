import { getTranslations } from "next-intl/server";
import { PharmacistDutyChip } from "@/components/pharmacist-duty-chip";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

/**
 * Server component: shows the pharmacist currently on duty (open entry in the duty log) with registration number,
 * e.g. for invoices or the dashboard. Renders nothing when nobody has started a duty.
 *   <PharmacistOnDuty />
 */
export async function PharmacistOnDuty({ className }: { className?: string }) {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("pharmacist_duty_log")
    .select("pharmacist_name, registration_no")
    .eq("store_id", profile.store_id)
    .is("ended_at", null)
    .order("started_at", { ascending: false })
    .limit(2);
  if (!data || data.length === 0) return null;
  const t = await getTranslations("Compliance");
  const first = data[0];
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5", className)}>
      <PharmacistDutyChip label={t("onDutyNow")} name={first.pharmacist_name} regNo={first.registration_no} />
      {data.length > 1 ? <span className="text-xs text-muted-foreground">+{data.length - 1}</span> : null}
    </span>
  );
}
