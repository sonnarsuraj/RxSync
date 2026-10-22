import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ClipboardList, FileBadge2, Pill, Syringe, Thermometer, Trash2, UserCheck, type LucideIcon } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { LicenceReminderCard } from "@/components/licence-reminder-card";
import { PharmacistOnDuty } from "@/components/pharmacist-on-duty";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { tempStatus } from "@/lib/compliance";

const CARDS: Array<{ href: string; key: string; desc: string; icon: LucideIcon }> = [
  { href: "/dashboard/compliance/schedule-register", key: "scheduleRegister", desc: "scheduleRegisterDesc", icon: ClipboardList },
  { href: "/dashboard/compliance/narcotics", key: "narcotics", desc: "narcoticsDesc", icon: Syringe },
  { href: "/dashboard/compliance/pharmacist-log", key: "pharmacistLog", desc: "pharmacistLogDesc", icon: UserCheck },
  { href: "/dashboard/compliance/licences", key: "licences", desc: "licencesDesc", icon: FileBadge2 },
  { href: "/dashboard/compliance/fridge-log", key: "fridgeLog", desc: "fridgeLogDesc", icon: Thermometer },
  { href: "/dashboard/compliance/disposal", key: "disposal", desc: "disposalDesc", icon: Trash2 },
];

export default async function CompliancePage() {
  const t = await getTranslations("Compliance");
  const profile = await getCurrentProfile();
  let lastTemp: { c: number; at: string } | null = null;
  let scheduled = 0;
  if (profile?.store_id) {
    const supabase = await createClient();
    const [{ data: last }, { count }] = await Promise.all([
      supabase.from("fridge_temperature_log").select("temperature_c, recorded_at").eq("store_id", profile.store_id).order("recorded_at", { ascending: false }).limit(1),
      supabase.from("medicines").select("id", { count: "exact", head: true }).eq("store_id", profile.store_id).not("drug_schedule", "is", null),
    ]);
    if (last?.[0]) lastTemp = { c: Number(last[0].temperature_c), at: last[0].recorded_at };
    scheduled = count ?? 0;
  }
  const temp = lastTemp ? tempStatus(lastTemp.c) : null;

  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("title")} description={t("subtitle")} />
      <LicenceReminderCard />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <PharmacistOnDuty />
        {lastTemp ? (
          <span className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium " + (temp === "ok" ? "border-border" : temp === "warn" ? "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" : "border-red-300 bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200")}>
            <Thermometer className="h-3.5 w-3.5" aria-hidden />
            {t("lastFridge", { temp: lastTemp.c.toFixed(1), time: new Date(lastTemp.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" }) })}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Pill className="h-3.5 w-3.5" aria-hidden />
          {scheduled > 0 ? t("scheduledCount", { count: scheduled }) : t("scheduledNone")}
        </span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="flex h-full flex-col gap-1.5 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="font-medium">{t(c.key)}</span>
              <span className="text-xs text-muted-foreground">{t(c.desc)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
