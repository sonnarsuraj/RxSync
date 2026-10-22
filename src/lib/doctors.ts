// Prescribing-doctor maths + a quick-pick helper. Doctors are free text on bills (sales.doctor_name / doctor_reg_no), so
// "Dr. A Sharma", "DR A SHARMA" and "a.sharma" must land on one row.
import type { SupabaseClient } from "@supabase/supabase-js";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Case/punctuation/"Dr" insensitive identity of a doctor name; "" when nothing usable is left. */
export function normalizeDoctorKey(name: string | null | undefined): string {
  if (!name) return "";
  const tokens = name
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (tokens.length > 1 && (tokens[0] === "dr" || tokens[0] === "doctor")) tokens.shift();
  return tokens.join(" ");
}

export type DoctorSale = {
  id: number;
  sale_date: string;
  total: number | string;
  doctor_name: string | null;
  doctor_reg_no: string | null;
};
export type DoctorSaleItem = { sale_id: number; medicine_name: string; quantity: number };

export type DoctorRow = {
  key: string;
  name: string;
  regNo: string | null;
  bills: number;
  revenue: number;
  lastDate: string;
  topMedicines: { name: string; units: number }[];
};

function mostCommon(counts: Map<string, number>): string | null {
  let best: string | null = null;
  let bestN = 0;
  for (const [k, n] of counts) if (n > bestN || (n === bestN && best !== null && k < best)) { best = k; bestN = n; }
  return best;
}

export function aggregateDoctors(sales: DoctorSale[], items: DoctorSaleItem[], topN = 3): DoctorRow[] {
  type Acc = { names: Map<string, number>; regs: Map<string, number>; bills: number; revenue: number; last: string; meds: Map<string, number> };
  const byKey = new Map<string, Acc>();
  const keyOfSale = new Map<number, string>();
  for (const s of sales) {
    const key = normalizeDoctorKey(s.doctor_name);
    if (!key) continue;
    keyOfSale.set(s.id, key);
    const a = byKey.get(key) ?? { names: new Map(), regs: new Map(), bills: 0, revenue: 0, last: "", meds: new Map() };
    const nm = (s.doctor_name ?? "").trim().replace(/\s+/g, " ");
    a.names.set(nm, (a.names.get(nm) ?? 0) + 1);
    const reg = (s.doctor_reg_no ?? "").trim();
    if (reg) a.regs.set(reg, (a.regs.get(reg) ?? 0) + 1);
    a.bills += 1;
    a.revenue += Number(s.total);
    if (s.sale_date > a.last) a.last = s.sale_date;
    byKey.set(key, a);
  }
  for (const it of items) {
    const key = keyOfSale.get(it.sale_id);
    if (!key) continue;
    const a = byKey.get(key);
    if (!a) continue;
    a.meds.set(it.medicine_name, (a.meds.get(it.medicine_name) ?? 0) + it.quantity);
  }
  return [...byKey.entries()]
    .map(([key, a]) => ({
      key,
      name: mostCommon(a.names) ?? key,
      regNo: mostCommon(a.regs),
      bills: a.bills,
      revenue: r2(a.revenue),
      lastDate: a.last,
      topMedicines: [...a.meds.entries()]
        .map(([name, units]) => ({ name, units }))
        .sort((x, y) => y.units - x.units || x.name.localeCompare(y.name))
        .slice(0, topN),
    }))
    .sort((x, y) => y.revenue - x.revenue || y.bills - x.bills || x.name.localeCompare(y.name));
}

export type FrequentDoctor = { name: string; regNo: string | null; bills: number; lastDate: string };

/** Most-used doctors first (by number of bills, then most recent) - for quick-pick lists in billing and similar forms. */
export function frequentDoctors(sales: DoctorSale[], limit = 8): FrequentDoctor[] {
  return aggregateDoctors(sales, [])
    .map((d) => ({ name: d.name, regNo: d.regNo, bills: d.bills, lastDate: d.lastDate }))
    .sort((x, y) => y.bills - x.bills || (y.lastDate > x.lastDate ? 1 : -1))
    .slice(0, limit);
}

/**
 * Loads the store's frequent doctors from its recent Rx bills (last `days` days, default 180). RLS already limits the
 * rows to the caller's store; `storeId` just keeps the query on the store index.
 */
export async function loadFrequentDoctors(supabase: SupabaseClient, storeId: number, limit = 8, days = 180): Promise<FrequentDoctor[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data } = await supabase
    .from("sales")
    .select("id, sale_date, total, doctor_name, doctor_reg_no")
    .eq("store_id", storeId)
    .not("doctor_name", "is", null)
    .gte("sale_date", since)
    .order("sale_date", { ascending: false })
    .limit(2000);
  return frequentDoctors((data ?? []) as DoctorSale[], limit);
}
