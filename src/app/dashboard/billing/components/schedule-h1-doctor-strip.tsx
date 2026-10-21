"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { topDoctors, type DoctorSuggestion } from "./billing-helpers";

// How many recent bills to read when looking for this store's usual prescribers.
const RECENT_BILLS = 150;

/**
 * Shown while the bill holds a prescription-only medicine. One tap on a doctor this store has billed before fills in
 * both the name and the registration number, so the compliance details do not have to be typed at the counter.
 * Mounted only while needed, so the lookup runs once and only when it is useful.
 */
export function ScheduleH1DoctorStrip({
  storeId,
  doctorName,
  doctorRegNo,
  onPick,
}: {
  storeId: number;
  doctorName: string;
  doctorRegNo: string;
  onPick: (name: string, regNo: string) => void;
}) {
  const t = useTranslations("BillingPos");
  const [doctors, setDoctors] = useState<DoctorSuggestion[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await createClient()
        .from("sales")
        .select("doctor_name, doctor_reg_no")
        .eq("store_id", storeId)
        .not("doctor_name", "is", null)
        .order("sale_date", { ascending: false })
        .limit(RECENT_BILLS)
        .returns<{ doctor_name: string | null; doctor_reg_no: string | null }[]>();
      if (alive && data) setDoctors(topDoctors(data, 4));
    })();
    return () => {
      alive = false;
    };
  }, [storeId]);

  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

  return (
    <div className="rounded-2xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.75} />
        <div className="min-w-0">
          <p className="text-sm font-medium text-warning">{t("h1Title")}</p>
          <p className="text-xs text-warning/80">{doctorName.trim() ? t("h1Filled") : t("h1Hint")}</p>
        </div>
      </div>
      {doctors.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {doctors.map((d) => {
            const selected = same(d.name, doctorName);
            return (
              <button
                key={d.name}
                type="button"
                aria-pressed={selected}
                onClick={() => onPick(d.name, d.regNo)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors active:scale-95",
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-amber-200 dark:border-amber-400/30 bg-card text-foreground hover:bg-amber-200",
                )}
                title={d.regNo ? t("regNoIs", { no: d.regNo }) : undefined}
              >
                {selected ? <Check className="h-3 w-3" strokeWidth={2} /> : null}
                {d.name}
              </button>
            );
          })}
        </div>
      ) : null}
      {doctorName.trim() && !doctorRegNo.trim() ? <p className="mt-2 text-[0.6875rem] text-warning/80">{t("h1NoRegNo")}</p> : null}
    </div>
  );
}
