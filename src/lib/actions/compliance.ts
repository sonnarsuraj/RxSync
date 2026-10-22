"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { canWriteCompliance } from "@/lib/compliance-access";
import { logAuditEvent } from "@/lib/audit";
import { FRIDGE_MIN_C, FRIDGE_MAX_C } from "@/lib/compliance";

export type ComplianceResult = { success: true; id?: number } | { success: false; error: string };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalidInput");
const idSchema = z.coerce.number().int().positive();

/** Profile of a signed-in store member allowed to write, or an error code. */
async function writer() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { ok: false as const, error: "notAuthenticated" };
  if (!canWriteCompliance(profile.role)) return { ok: false as const, error: "forbidden" };
  return { ok: true as const, profile, storeId: profile.store_id };
}

/** "YYYY-MM-DDTHH:mm" typed on the device is Indian time. */
function istToIso(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00+05:30` : v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

async function audit(
  w: { profile: { id: string }; storeId: number },
  action: string,
  targetId: number | string | undefined,
  details: Record<string, unknown>,
) {
  await logAuditEvent({ actorId: w.profile.id, storeId: w.storeId, action, targetId: targetId != null ? String(targetId) : null, details });
}

// ---------------------------------------------------------------- pharmacist duty
const dutySchema = z.object({
  pharmacistName: z.string().trim().min(1).max(120),
  registrationNo: z.string().trim().min(1).max(60),
});

export async function startDuty(input: z.input<typeof dutySchema>): Promise<ComplianceResult> {
  const parsed = dutySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };

  const supabase = await createClient();
  const { data: open } = await supabase
    .from("pharmacist_duty_log")
    .select("id")
    .eq("store_id", w.storeId)
    .eq("registration_no", parsed.data.registrationNo)
    .is("ended_at", null)
    .limit(1);
  if (open && open.length > 0) return { success: false, error: "alreadyOnDuty" };

  const { data, error } = await supabase
    .from("pharmacist_duty_log")
    .insert({ store_id: w.storeId, pharmacist_name: parsed.data.pharmacistName, registration_no: parsed.data.registrationNo, created_by: w.profile.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("startDuty failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await audit(w, "compliance.duty_start", data.id, { pharmacist: parsed.data.pharmacistName, registration_no: parsed.data.registrationNo });
  revalidatePath("/dashboard/compliance/pharmacist-log");
  return { success: true, id: data.id };
}

export async function endDuty(dutyId: number): Promise<ComplianceResult> {
  const id = idSchema.safeParse(dutyId);
  if (!id.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pharmacist_duty_log")
    .update({ ended_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("store_id", w.storeId)
    .is("ended_at", null)
    .select("id");
  if (error || !data || data.length === 0) return { success: false, error: "saveFailed" };
  await audit(w, "compliance.duty_end", id.data, {});
  revalidatePath("/dashboard/compliance/pharmacist-log");
  return { success: true };
}

export async function deleteDuty(dutyId: number): Promise<ComplianceResult> {
  return deleteRow("pharmacist_duty_log", dutyId, "compliance.duty_delete", "/dashboard/compliance/pharmacist-log");
}

// ---------------------------------------------------------------- licences
const licenceSchema = z.object({
  id: idSchema.optional(),
  licenceType: z.string().trim().min(1).max(120),
  number: z.string().trim().min(1).max(80),
  issuedOn: isoDay.optional().or(z.literal("").transform(() => undefined)),
  expiresOn: isoDay,
  notes: optionalText(500),
});

export async function saveLicence(input: z.input<typeof licenceSchema>): Promise<ComplianceResult> {
  const parsed = licenceSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const d = parsed.data;
  if (d.issuedOn && d.issuedOn > d.expiresOn) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const row = {
    licence_type: d.licenceType,
    number: d.number,
    issued_on: d.issuedOn ?? null,
    expires_on: d.expiresOn,
    notes: d.notes ?? null,
  };
  let id = d.id;
  if (id) {
    const { data, error } = await supabase.from("store_licences").update(row).eq("id", id).eq("store_id", w.storeId).select("id");
    if (error || !data || data.length === 0) return { success: false, error: "saveFailed" };
  } else {
    const { data, error } = await supabase
      .from("store_licences")
      .insert({ ...row, store_id: w.storeId, created_by: w.profile.id })
      .select("id")
      .single();
    if (error || !data) {
      console.error("saveLicence failed:", error);
      return { success: false, error: "saveFailed" };
    }
    id = data.id;
  }
  await audit(w, d.id ? "compliance.licence_update" : "compliance.licence_add", id, { type: d.licenceType, number: d.number, expires_on: d.expiresOn });
  revalidatePath("/dashboard/compliance/licences");
  revalidatePath("/dashboard");
  return { success: true, id };
}

export async function deleteLicence(licenceId: number): Promise<ComplianceResult> {
  return deleteRow("store_licences", licenceId, "compliance.licence_delete", "/dashboard/compliance/licences");
}

// ---------------------------------------------------------------- fridge
const fridgeSchema = z.object({
  temperatureC: z.coerce.number().finite().min(-50).max(60),
  location: z.string().trim().min(1).max(80).default("Main fridge"),
  recordedBy: optionalText(120),
  recordedAt: optionalText(40),
});

export async function addFridgeReading(input: z.input<typeof fridgeSchema>): Promise<ComplianceResult & { outOfRange?: boolean }> {
  const parsed = fridgeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const d = parsed.data;
  const when = istToIso(d.recordedAt);
  if (d.recordedAt && !when) return { success: false, error: "invalidInput" };
  if (when && Date.parse(when) > Date.now() + 5 * 60_000) return { success: false, error: "futureDate" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const rounded = Math.round(d.temperatureC * 10) / 10;
  const { data, error } = await supabase
    .from("fridge_temperature_log")
    .insert({
      store_id: w.storeId,
      temperature_c: rounded,
      location: d.location,
      recorded_by: d.recordedBy ?? null,
      ...(when ? { recorded_at: when } : {}),
      created_by: w.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("addFridgeReading failed:", error);
    return { success: false, error: "saveFailed" };
  }
  const outOfRange = rounded < FRIDGE_MIN_C || rounded > FRIDGE_MAX_C;
  await audit(w, "compliance.fridge_add", data.id, { temperature_c: rounded, location: d.location, out_of_range: outOfRange });
  revalidatePath("/dashboard/compliance/fridge-log");
  return { success: true, id: data.id, outOfRange };
}

export async function deleteFridgeReading(readingId: number): Promise<ComplianceResult> {
  return deleteRow("fridge_temperature_log", readingId, "compliance.fridge_delete", "/dashboard/compliance/fridge-log");
}

// ---------------------------------------------------------------- disposal (informational only: never touches stock)
const disposalSchema = z.object({
  disposedOn: isoDay,
  medicineName: z.string().trim().min(1).max(300),
  batchNo: optionalText(80),
  quantity: z.coerce.number().finite().positive().max(10_000_000),
  reason: z.string().trim().min(1).max(200),
  method: optionalText(200),
  witness: optionalText(120),
  notes: optionalText(500),
});

export async function addDisposal(input: z.input<typeof disposalSchema>): Promise<ComplianceResult> {
  const parsed = disposalSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const d = parsed.data;
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("disposal_register")
    .insert({
      store_id: w.storeId,
      disposed_on: d.disposedOn,
      medicine_name: d.medicineName,
      batch_no: d.batchNo ?? null,
      quantity: d.quantity,
      reason: d.reason,
      method: d.method ?? null,
      witness: d.witness ?? null,
      notes: d.notes ?? null,
      created_by: w.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("addDisposal failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await audit(w, "compliance.disposal_add", data.id, { medicine: d.medicineName, batch_no: d.batchNo, quantity: d.quantity, reason: d.reason });
  revalidatePath("/dashboard/compliance/disposal");
  return { success: true, id: data.id };
}

export async function deleteDisposal(disposalId: number): Promise<ComplianceResult> {
  return deleteRow("disposal_register", disposalId, "compliance.disposal_delete", "/dashboard/compliance/disposal");
}

// ---------------------------------------------------------------- shared
async function deleteRow(
  table: "pharmacist_duty_log" | "store_licences" | "fridge_temperature_log" | "disposal_register",
  rowId: number,
  action: string,
  path: string,
): Promise<ComplianceResult> {
  const id = idSchema.safeParse(rowId);
  if (!id.success) return { success: false, error: "invalidInput" };
  const w = await writer();
  if (!w.ok) return { success: false, error: w.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from(table).delete().eq("id", id.data).eq("store_id", w.storeId).select("id");
  if (error || !data || data.length === 0) {
    if (error) console.error(`${action} failed:`, error);
    return { success: false, error: "deleteFailed" };
  }
  await audit(w, action, id.data, {});
  revalidatePath(path);
  if (table === "store_licences") revalidatePath("/dashboard");
  return { success: true };
}
