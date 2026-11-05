"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteAccounts } from "@/lib/accounts-access";
import { logAuditEvent } from "@/lib/audit";
import { loadDayFigures } from "@/lib/accounts-data";
import { countedFromStored, expectedCash, isDayKey, normalizeDenominations, toStoredDenominations, todayIST, varianceOf } from "@/lib/cash-book";
import { canMoveStatus, CHEQUE_DIRECTIONS, CHEQUE_STATUSES, PARTY_TYPES } from "@/lib/cheques";

export type AccountsResult = { success: true; id?: number } | { success: false; error: string };

const dayKey = z.string().refine(isDayKey, "invalidInput");
const idSchema = z.coerce.number().int().positive();
const text = (max: number) => z.string().trim().max(max);

async function writer() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { ok: false as const, error: "notAuthenticated" };
  if (!canWriteAccounts(profile.role)) return { ok: false as const, error: "forbidden" };
  return { ok: true as const, profile, storeId: profile.store_id };
}

async function audit(w: { profile: { id: string }; storeId: number }, action: string, targetId: number | string | undefined, details: Record<string, unknown>) {
  await logAuditEvent({ actorId: w.profile.id, storeId: w.storeId, action, targetId: targetId != null ? String(targetId) : null, details });
}

// ------------------------------------------------------------------------------------------------ cash book
const cashDaySchema = z.object({
  day: dayKey,
  openingFloat: z.coerce.number().min(0).max(1e9),
  includeUdhaar: z.boolean(),
  denominations: z.record(z.string(), z.unknown()),
  notes: text(500).optional(),
});

/** Saves (or re-saves) a day. The expected cash is recomputed here from the database, never taken from the browser. */
export async function saveCashBookDay(input: z.input<typeof cashDaySchema>): Promise<AccountsResult> {
  const parsed = cashDaySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  if (parsed.data.day > todayIST()) return { success: false, error: "futureDay" };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("cash_book_days").select("id, locked_at").eq("store_id", w.storeId).eq("day", parsed.data.day).maybeSingle();
  if (existing?.locked_at) return { success: false, error: "dayLocked" };

  const { figures, error: loadError } = await loadDayFigures(supabase, w.storeId, parsed.data.day);
  if (loadError) return { success: false, error: "saveFailed" };
  const { counts, coins } = normalizeDenominations(parsed.data.denominations);
  const stored = toStoredDenominations(counts, coins);
  const counted = countedFromStored(stored);
  const expected = expectedCash(figures, parsed.data.openingFloat, parsed.data.includeUdhaar);
  const row = {
    store_id: w.storeId,
    day: parsed.data.day,
    opening_float: parsed.data.openingFloat,
    expected_cash: expected,
    counted_cash: counted,
    variance: varianceOf(counted, expected),
    denominations: stored,
    notes: parsed.data.notes || null,
  };
  const { data, error } = existing
    ? await supabase.from("cash_book_days").update(row).eq("id", existing.id).eq("store_id", w.storeId).select("id").single()
    : await supabase.from("cash_book_days").insert({ ...row, created_by: w.profile.id }).select("id").single();
  if (error || !data) {
    console.error("saveCashBookDay failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await audit(w, "accounts.cash_day_save", data.id, { day: row.day, expected, counted, variance: row.variance });
  revalidatePath("/dashboard/accounts/cash-book");
  return { success: true, id: data.id };
}

export async function lockCashBookDay(day: string): Promise<AccountsResult> {
  const d = dayKey.safeParse(day);
  if (!d.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cash_book_days")
    .update({ locked_at: new Date().toISOString(), locked_by: w.profile.id })
    .eq("store_id", w.storeId)
    .eq("day", d.data)
    .is("locked_at", null)
    .select("id");
  if (error) {
    console.error("lockCashBookDay failed:", error);
    return { success: false, error: "saveFailed" };
  }
  if (!data || data.length === 0) return { success: false, error: "notSaved" };
  await audit(w, "accounts.cash_day_lock", data[0].id, { day: d.data });
  revalidatePath("/dashboard/accounts/cash-book");
  return { success: true, id: data[0].id };
}

/** Owner only (the database trigger enforces this too). */
export async function unlockCashBookDay(day: string): Promise<AccountsResult> {
  const d = dayKey.safeParse(day);
  if (!d.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  if (w.profile.role !== "owner") return { success: false, error: "ownerOnly" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cash_book_days")
    .update({ locked_at: null, locked_by: null })
    .eq("store_id", w.storeId)
    .eq("day", d.data)
    .not("locked_at", "is", null)
    .select("id");
  if (error) {
    console.error("unlockCashBookDay failed:", error);
    return { success: false, error: "saveFailed" };
  }
  if (!data || data.length === 0) return { success: false, error: "notSaved" };
  await audit(w, "accounts.cash_day_unlock", data[0].id, { day: d.data });
  revalidatePath("/dashboard/accounts/cash-book");
  return { success: true, id: data[0].id };
}

// ------------------------------------------------------------------------------------------------ cheques
const chequeSchema = z.object({
  id: idSchema.optional(),
  direction: z.enum(CHEQUE_DIRECTIONS),
  partyType: z.enum(PARTY_TYPES),
  partyId: idSchema.optional(),
  partyName: text(160).min(1),
  chequeNo: text(40).min(1),
  bank: text(80).optional(),
  amount: z.coerce.number().positive().max(1e10),
  chequeDate: dayKey,
  notes: text(500).optional(),
});

export async function saveCheque(input: z.input<typeof chequeSchema>): Promise<AccountsResult> {
  const parsed = chequeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const d = parsed.data;
  const fields = {
    direction: d.direction,
    party_type: d.partyType,
    party_id: d.partyId ?? null,
    party_name: d.partyName,
    cheque_no: d.chequeNo,
    bank: d.bank || null,
    amount: Math.round(d.amount * 100) / 100,
    cheque_date: d.chequeDate,
    notes: d.notes || null,
  };
  const supabase = await createClient();
  let id = d.id;
  if (id) {
    const { data, error } = await supabase.from("post_dated_cheques").update(fields).eq("id", id).eq("store_id", w.storeId).select("id");
    if (error) {
      console.error("saveCheque update failed:", error);
      return { success: false, error: "saveFailed" };
    }
    if (!data || data.length === 0) return { success: false, error: "notFound" };
    await audit(w, "accounts.cheque_update", id, { cheque_no: d.chequeNo, amount: fields.amount });
  } else {
    const { data, error } = await supabase.from("post_dated_cheques").insert({ ...fields, store_id: w.storeId, created_by: w.profile.id }).select("id").single();
    if (error || !data) {
      console.error("saveCheque insert failed:", error);
      return { success: false, error: "saveFailed" };
    }
    id = data.id as number;
    await audit(w, "accounts.cheque_add", id, { cheque_no: d.chequeNo, amount: fields.amount, direction: d.direction });
  }
  revalidatePath("/dashboard/accounts/cheques");
  return { success: true, id };
}

const statusSchema = z.object({ id: idSchema, status: z.enum(CHEQUE_STATUSES) });

export async function setChequeStatus(id: number, status: string): Promise<AccountsResult> {
  const parsed = statusSchema.safeParse({ id, status });
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data: cur } = await supabase.from("post_dated_cheques").select("status").eq("id", parsed.data.id).eq("store_id", w.storeId).maybeSingle();
  if (!cur) return { success: false, error: "notFound" };
  if (!canMoveStatus(cur.status, parsed.data.status)) return { success: false, error: "badTransition" };
  const { error } = await supabase.from("post_dated_cheques").update({ status: parsed.data.status }).eq("id", parsed.data.id).eq("store_id", w.storeId);
  if (error) {
    console.error("setChequeStatus failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await audit(w, "accounts.cheque_status", parsed.data.id, { from: cur.status, to: parsed.data.status });
  revalidatePath("/dashboard/accounts/cheques");
  return { success: true, id: parsed.data.id };
}

export async function deleteCheque(id: number): Promise<AccountsResult> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from("post_dated_cheques").delete().eq("id", parsed.data).eq("store_id", w.storeId).select("id, cheque_no, amount");
  if (error) {
    console.error("deleteCheque failed:", error);
    return { success: false, error: "saveFailed" };
  }
  if (!data || data.length === 0) return { success: false, error: "notFound" };
  await audit(w, "accounts.cheque_delete", parsed.data, { cheque_no: data[0].cheque_no, amount: data[0].amount });
  revalidatePath("/dashboard/accounts/cheques");
  return { success: true };
}

// ------------------------------------------------------------------------------------------------ supplier credit days
export async function setSupplierCreditDays(supplierId: number, creditDays: number | null): Promise<AccountsResult> {
  const parsed = z.object({ id: idSchema, days: z.number().int().min(0).max(365).nullable() }).safeParse({ id: supplierId, days: creditDays });
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from("suppliers").update({ credit_days: parsed.data.days }).eq("id", parsed.data.id).eq("store_id", w.storeId).select("id");
  if (error) {
    console.error("setSupplierCreditDays failed:", error);
    return { success: false, error: "saveFailed" };
  }
  if (!data || data.length === 0) return { success: false, error: "notFound" };
  await audit(w, "accounts.supplier_credit_days", parsed.data.id, { credit_days: parsed.data.days });
  revalidatePath("/dashboard/accounts/payables");
  return { success: true };
}

export type ChequePostResult = { success: true; party: string; amount: number } | { success: false; error: "notFound" | "notClearedYet" | "notApplicable" | "noMatch" | "ambiguous" | "alreadyPosted" | "forbidden" | "saveFailed" };

/**
 * After a cheque is marked cleared, records it as a payment on the matching customer's udhaar (received cheque) or the
 * matching supplier's payable (issued cheque). The cheque only stores a party NAME, so it is matched by exact name within
 * the store: zero or several matches record nothing and the owner records it by hand. Posted at most once per cheque.
 */
export async function postChequeToLedger(chequeId: number): Promise<ChequePostResult> {
  const w = await writer();
  if (!w.ok) return { success: false, error: "forbidden" };
  const supabase = await createClient();
  const { data: ch } = await supabase
    .from("post_dated_cheques")
    .select("id, direction, party_type, party_name, cheque_no, amount, status")
    .eq("id", chequeId)
    .eq("store_id", w.storeId)
    .maybeSingle<{ id: number; direction: string; party_type: string; party_name: string; cheque_no: string; amount: number | string; status: string }>();
  if (!ch) return { success: false, error: "notFound" };
  if (ch.status !== "cleared") return { success: false, error: "notClearedYet" };
  const customerSide = ch.direction === "received" && ch.party_type === "customer";
  const supplierSide = ch.direction === "issued" && ch.party_type === "supplier";
  if (!customerSide && !supplierSide) return { success: false, error: "notApplicable" };
  const amount = Math.round(Number(ch.amount) * 100) / 100;
  if (!(amount > 0)) return { success: false, error: "notApplicable" };

  const marker = `Cheque ${ch.cheque_no} cleared (#${ch.id})`;
  const table = customerSide ? "customer_credit_transactions" : "supplier_payable_transactions";
  const { count: already } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("store_id", w.storeId).eq("note", marker);
  if (already && already > 0) return { success: false, error: "alreadyPosted" };

  const partyTable = customerSide ? "customers" : "suppliers";
  const { data: matches } = await supabase.from(partyTable).select("id, name").eq("store_id", w.storeId).ilike("name", ch.party_name.trim().replace(/[%_]/g, (m) => "\\" + m)).limit(3);
  const exact = (matches ?? []).filter((m: { name: string }) => m.name.trim().toLowerCase() === ch.party_name.trim().toLowerCase());
  if (exact.length === 0) return { success: false, error: "noMatch" };
  if (exact.length > 1) return { success: false, error: "ambiguous" };

  const party = exact[0] as { id: number; name: string };
  const { error } = customerSide
    ? await supabase.from("customer_credit_transactions").insert({ store_id: w.storeId, customer_id: party.id, type: "payment", amount: -amount, note: marker, created_by: w.profile.id })
    : await supabase.from("supplier_payable_transactions").insert({ store_id: w.storeId, supplier_id: party.id, type: "payment", amount: -amount, note: marker, payment_mode: "bank", created_by: w.profile.id });
  if (error) {
    console.error("postChequeToLedger failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await audit(w, "accounts.cheque_posted", ch.id, { party: party.name, amount, side: customerSide ? "customer" : "supplier" });
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard/accounts/cheques");
  return { success: true, party: party.name, amount };
}
