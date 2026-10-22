import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { classifySchedule, periodRange, type RegisterSchedule } from "@/lib/compliance";
import { PeriodPicker } from "../compliance-ui";
import { ScheduleRegisterClient, type RegisterRow } from "./schedule-register-client";

type Raw = {
  id: number;
  quantity: number;
  free_quantity: number | null;
  medicines: { name: string; drug_schedule: string | null; prescription_required: boolean };
  medicine_batches: { batch_no: string } | null;
  sales: {
    id: number;
    sale_number: string;
    sale_date: string;
    doctor_name: string | null;
    doctor_reg_no: string | null;
    customers: { name: string; phone: string | null } | null;
  };
};

export default async function ScheduleRegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("Compliance");
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const period = periodRange(sp, 30);

  let rows: RegisterRow[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await fetchAllRows<Raw>((from, to) =>
      supabase
        .from("sale_items")
        .select(
          "id, quantity, free_quantity, medicines!inner(name, drug_schedule, prescription_required), medicine_batches(batch_no), sales!inner(id, sale_number, sale_date, doctor_name, doctor_reg_no, customers(name, phone))",
        )
        .eq("sales.store_id", profile.store_id!)
        .eq("sales.status", "completed")
        .gte("sales.sale_date", period.fromIso)
        .lte("sales.sale_date", period.toIso)
        .or("drug_schedule.not.is.null,prescription_required.eq.true", { referencedTable: "medicines" })
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: Raw[] | null; error: { message: string } | null }>,
    );
    failed = !!error;
    rows = data
      .map((r): RegisterRow | null => {
        const schedule = classifySchedule(r.medicines.drug_schedule, r.medicines.prescription_required) as RegisterSchedule | null;
        if (!schedule) return null;
        return {
          id: r.id,
          saleId: r.sales.id,
          saleNumber: r.sales.sale_number,
          date: r.sales.sale_date,
          customerName: r.sales.customers?.name ?? null,
          phone: r.sales.customers?.phone ?? null,
          medicine: r.medicines.name,
          schedule,
          batchNo: r.medicine_batches?.batch_no ?? null,
          qty: Number(r.quantity) + Number(r.free_quantity ?? 0),
          doctorName: r.sales.doctor_name,
          doctorRegNo: r.sales.doctor_reg_no,
        };
      })
      .filter((r): r is RegisterRow => r !== null)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  }

  return (
    <div className="flex flex-col gap-4">
      <PageIntro title={t("scheduleRegister")} description={t("scheduleRegisterDesc")} />
      <PeriodPicker fromKey={period.fromKey} toKey={period.toKey} days={period.days} custom={period.custom} />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      <ScheduleRegisterClient rows={rows} storeName={profile?.store?.name ?? ""} fromKey={period.fromKey} toKey={period.toKey} />
    </div>
  );
}
