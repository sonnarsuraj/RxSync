"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";

export type PlusResult = { success: true; id?: number } | { success: false; error: string };

const idSchema = z.coerce.number().int().positive();
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function member() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || profile.role === "platform_admin") return null;
  return { profile, storeId: profile.store_id };
}

const roleCanDelete = (role: string) => role === "owner" || role === "pharmacist" || role === "accountant";

// ---------------------------------------------------------------- promise to pay
const promiseSchema = z.object({
  customerId: idSchema,
  amount: z.coerce.number().positive().max(99999999.99),
  promisedOn: dayKey,
  note: z.string().trim().max(300).optional(),
});

export async function addPromise(input: z.input<typeof promiseSchema>): Promise<PlusResult> {
  const parsed = promiseSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const m = await member();
  if (!m) return { success: false, error: "notAuthenticated" };
  if (parsed.data.promisedOn < todayIST()) return { success: false, error: "pastDate" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_promises")
    .insert({
      store_id: m.storeId,
      customer_id: parsed.data.customerId,
      promised_amount: Math.round(parsed.data.amount * 100) / 100,
      promised_on: parsed.data.promisedOn,
      note: parsed.data.note || null,
      created_by: m.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("addPromise failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await logAuditEvent({ actorId: m.profile.id, storeId: m.storeId, action: "customer.promise_add", targetId: String(data.id), details: { customer_id: parsed.data.customerId, amount: parsed.data.amount, promised_on: parsed.data.promisedOn } });
  revalidatePath(`/dashboard/customers/${parsed.data.customerId}`);
  revalidatePath("/dashboard/customers/promises");
  return { success: true, id: data.id };
}

export async function setPromiseStatus(promiseId: number, status: "pending" | "kept" | "missed" | "cancelled"): Promise<PlusResult> {
  const idp = idSchema.safeParse(promiseId);
  const st = z.enum(["pending", "kept", "missed", "cancelled"]).safeParse(status);
  if (!idp.success || !st.success) return { success: false, error: "invalidInput" };
  const m = await member();
  if (!m) return { success: false, error: "notAuthenticated" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_promises")
    .update({ status: st.data, resolved_at: st.data === "pending" ? null : new Date().toISOString() })
    .eq("id", idp.data)
    .eq("store_id", m.storeId)
    .select("id, customer_id")
    .maybeSingle();
  if (error || !data) return { success: false, error: "saveFailed" };
  await logAuditEvent({ actorId: m.profile.id, storeId: m.storeId, action: "customer.promise_status", targetId: String(idp.data), details: { status: st.data } });
  revalidatePath(`/dashboard/customers/${data.customer_id}`);
  revalidatePath("/dashboard/customers/promises");
  return { success: true, id: idp.data };
}

// ---------------------------------------------------------------- health services
const healthSchema = z.object({
  customerId: idSchema.nullable().optional(),
  customerName: z.string().trim().max(120).optional(),
  serviceType: z.enum(["bp", "sugar", "weight", "temperature", "other"]),
  reading: z.string().trim().max(60).optional(),
  chargedAmount: z.coerce.number().min(0).max(999999.99).default(0),
});

export async function addHealthService(input: z.input<typeof healthSchema>): Promise<PlusResult> {
  const parsed = healthSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const d = parsed.data;
  if (!d.customerId && !d.customerName) return { success: false, error: "needCustomer" };
  const m = await member();
  if (!m) return { success: false, error: "notAuthenticated" };

  const supabase = await createClient();
  let name = d.customerName || null;
  if (d.customerId) {
    const { data: c } = await supabase.from("customers").select("name").eq("id", d.customerId).eq("store_id", m.storeId).maybeSingle();
    if (!c) return { success: false, error: "invalidInput" };
    name = c.name;
  }
  const { data, error } = await supabase
    .from("health_service_log")
    .insert({
      store_id: m.storeId,
      customer_id: d.customerId ?? null,
      customer_name: name,
      service_type: d.serviceType,
      reading: d.reading || null,
      charged_amount: Math.round(d.chargedAmount * 100) / 100,
      created_by: m.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("addHealthService failed:", error);
    return { success: false, error: "saveFailed" };
  }
  await logAuditEvent({ actorId: m.profile.id, storeId: m.storeId, action: "customer.health_service_add", targetId: String(data.id), details: { service_type: d.serviceType } });
  revalidatePath("/dashboard/customers/health-services");
  return { success: true, id: data.id };
}

export async function deleteHealthService(id: number): Promise<PlusResult> {
  const idp = idSchema.safeParse(id);
  if (!idp.success) return { success: false, error: "invalidInput" };
  const m = await member();
  if (!m) return { success: false, error: "notAuthenticated" };
  if (!roleCanDelete(m.profile.role)) return { success: false, error: "forbidden" };

  const supabase = await createClient();
  const { error } = await supabase.from("health_service_log").delete().eq("id", idp.data).eq("store_id", m.storeId);
  if (error) return { success: false, error: "saveFailed" };
  await logAuditEvent({ actorId: m.profile.id, storeId: m.storeId, action: "customer.health_service_delete", targetId: String(idp.data) });
  revalidatePath("/dashboard/customers/health-services");
  return { success: true };
}
