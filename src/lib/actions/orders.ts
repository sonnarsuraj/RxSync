"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, type Profile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { phoneSchema } from "@/lib/validators";
import { canTransition, nextPoNumber, statusAfterReceive, type PoStatus } from "@/lib/reorder";

// Who may do what (the database policies enforce the same split):
//   shortbook: owner / pharmacist / accountant / staff can ADD; only the first three can edit, change status or dismiss.
//   purchase orders: owner / pharmacist / accountant only (they carry purchase rates).
const WRITERS: Profile["role"][] = ["owner", "pharmacist", "accountant"];

async function requireWriter() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !WRITERS.includes(profile.role)) return null;
  return profile as Profile & { store_id: number };
}

async function requireShortbookAdder() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || ![...WRITERS, "staff"].includes(profile.role)) return null;
  return profile as Profile & { store_id: number };
}

function revalidateOrders() {
  revalidatePath("/dashboard/orders");
}

// ----------------------------------------------------------------------------------------------------------------
// Shortbook

const qtySchema = z.coerce.number().finite().gt(0).max(9_999_999);

const shortbookFields = {
  medicineId: z.number().int().positive().nullable().optional(),
  itemName: z.string().trim().min(1).max(200),
  quantity: qtySchema,
  customerId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: phoneSchema,
  notifyWhenAvailable: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
};

const shortbookCreateSchema = z.object(shortbookFields);
const shortbookUpdateSchema = z.object({ id: z.number().int().positive(), ...shortbookFields });
const statusSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["open", "ordered", "fulfilled", "dismissed"]),
});

export type ShortbookInput = z.input<typeof shortbookCreateSchema>;
export type OrdersResult = { error?: string; id?: number };

export async function createShortbookEntry(input: ShortbookInput): Promise<OrdersResult> {
  const parsed = shortbookCreateSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.message === "invalidPhone") ? "invalidPhone" : "invalidInput" };
  const profile = await requireShortbookAdder();
  if (!profile) return { error: "notAllowed" };
  const v = parsed.data;
  if (v.notifyWhenAvailable && !v.customerPhone) return { error: "phoneNeededForNotify" };

  const supabase = await createClient();
  // RLS only checks store_id, so make sure the linked medicine / customer belong to this store too.
  if (v.medicineId) {
    const { data: med } = await supabase.from("medicines").select("id").eq("id", v.medicineId).eq("store_id", profile.store_id).maybeSingle();
    if (!med) return { error: "invalidInput" };
  }
  if (v.customerId) {
    const { data: cust } = await supabase.from("customers").select("id").eq("id", v.customerId).eq("store_id", profile.store_id).maybeSingle();
    if (!cust) return { error: "invalidInput" };
  }
  const { data, error } = await supabase
    .from("shortbook_entries")
    .insert({
      store_id: profile.store_id,
      medicine_id: v.medicineId ?? null,
      item_name: v.itemName,
      quantity: v.quantity,
      customer_id: v.customerId ?? null,
      customer_name: v.customerName || null,
      customer_phone: v.customerPhone || null,
      notify_when_available: v.notifyWhenAvailable,
      note: v.note || null,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "saveFailed" };
  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "shortbook.create",
    targetId: String(data.id),
    details: { item: v.itemName, quantity: v.quantity },
  });
  revalidateOrders();
  return { id: data.id as number };
}

export async function updateShortbookEntry(input: z.input<typeof shortbookUpdateSchema>): Promise<OrdersResult> {
  const parsed = shortbookUpdateSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.message === "invalidPhone") ? "invalidPhone" : "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const v = parsed.data;
  if (v.notifyWhenAvailable && !v.customerPhone) return { error: "phoneNeededForNotify" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shortbook_entries")
    .update({
      medicine_id: v.medicineId ?? null,
      item_name: v.itemName,
      quantity: v.quantity,
      customer_id: v.customerId ?? null,
      customer_name: v.customerName || null,
      customer_phone: v.customerPhone || null,
      notify_when_available: v.notifyWhenAvailable,
      note: v.note || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", v.id)
    .eq("store_id", profile.store_id)
    .select("id");
  if (error || !data?.length) return { error: "saveFailed" };
  await logAuditEvent({ actorId: profile.id, storeId: profile.store_id, action: "shortbook.update", targetId: String(v.id) });
  revalidateOrders();
  return { id: v.id };
}

export async function setShortbookStatus(input: z.input<typeof statusSchema>): Promise<OrdersResult> {
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shortbook_entries")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("store_id", profile.store_id)
    .select("id");
  if (error || !data?.length) return { error: "saveFailed" };
  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: `shortbook.${parsed.data.status}`,
    targetId: String(parsed.data.id),
  });
  revalidateOrders();
  return { id: parsed.data.id };
}

// ----------------------------------------------------------------------------------------------------------------
// Purchase orders

const poItemSchema = z.object({
  medicineId: z.number().int().positive().nullable(),
  itemName: z.string().trim().min(1).max(200),
  quantity: qtySchema,
  rate: z.number().finite().min(0).max(99_999_999).nullable().optional(),
  shortbookId: z.number().int().positive().nullable().optional(),
});

const createPosSchema = z.object({
  groups: z
    .array(
      z.object({
        supplierId: z.number().int().positive().nullable(),
        items: z.array(poItemSchema).min(1).max(500),
      }),
    )
    .min(1)
    .max(50),
  expectedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export type CreatePosResult = { error?: string; created?: Array<{ id: number; poNumber: string }> };

async function allocatePo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storeId: number,
  supplierId: number | null,
  expectedOn: string | null,
) {
  // App-side max + 1, protected by the unique (store_id, po_number) index: on a clash, re-read and try again.
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data: existing } = await supabase.from("purchase_orders").select("po_number").eq("store_id", storeId);
    const poNumber = nextPoNumber((existing ?? []).map((r) => r.po_number as string));
    const { data, error } = await supabase
      .from("purchase_orders")
      .insert({ store_id: storeId, supplier_id: supplierId, po_number: poNumber, status: "draft", expected_on: expectedOn })
      .select("id, po_number")
      .single();
    if (!error && data) return { id: data.id as number, poNumber: data.po_number as string };
    if (error?.code !== "23505") return null;
  }
  return null;
}

export async function createPurchaseOrders(input: z.input<typeof createPosSchema>): Promise<CreatePosResult> {
  const parsed = createPosSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const supabase = await createClient();

  // Every supplier / medicine must belong to this store (RLS would hide others, but say so clearly).
  const supplierIds = [...new Set(parsed.data.groups.map((g) => g.supplierId).filter((x): x is number => x != null))];
  if (supplierIds.length) {
    const { data } = await supabase.from("suppliers").select("id").eq("store_id", profile.store_id).in("id", supplierIds);
    if ((data?.length ?? 0) !== supplierIds.length) return { error: "invalidInput" };
  }
  const medicineIds = [
    ...new Set(parsed.data.groups.flatMap((g) => g.items.map((i) => i.medicineId)).filter((x): x is number => x != null)),
  ];
  if (medicineIds.length) {
    const { data } = await supabase.from("medicines").select("id").eq("store_id", profile.store_id).in("id", medicineIds);
    if ((data?.length ?? 0) !== medicineIds.length) return { error: "invalidInput" };
  }

  const created: Array<{ id: number; poNumber: string }> = [];
  for (const group of parsed.data.groups) {
    const po = await allocatePo(supabase, profile.store_id, group.supplierId, parsed.data.expectedOn ?? null);
    if (!po) return { error: created.length ? "partiallyCreated" : "saveFailed", created };
    const { error } = await supabase.from("purchase_order_items").insert(
      group.items.map((i) => ({
        store_id: profile.store_id,
        po_id: po.id,
        medicine_id: i.medicineId,
        item_name: i.itemName,
        ordered_qty: i.quantity,
        rate: i.rate ?? null,
      })),
    );
    if (error) {
      await supabase.from("purchase_orders").delete().eq("id", po.id).eq("store_id", profile.store_id);
      return { error: created.length ? "partiallyCreated" : "saveFailed", created };
    }
    created.push(po);
    await logAuditEvent({
      actorId: profile.id,
      storeId: profile.store_id,
      action: "purchase_order.create",
      targetId: String(po.id),
      details: { poNumber: po.poNumber, supplierId: group.supplierId, lines: group.items.length },
    });
  }

  // Shortbook entries that went onto a PO are now "ordered" (they still show under "Now in stock" once stock lands).
  const shortbookIds = [
    ...new Set(parsed.data.groups.flatMap((g) => g.items.map((i) => i.shortbookId)).filter((x): x is number => x != null)),
  ];
  const sbMedicineIds = medicineIds;
  if (shortbookIds.length) {
    await supabase
      .from("shortbook_entries")
      .update({ status: "ordered", updated_at: new Date().toISOString() })
      .eq("store_id", profile.store_id)
      .eq("status", "open")
      .in("id", shortbookIds);
  }
  if (sbMedicineIds.length) {
    await supabase
      .from("shortbook_entries")
      .update({ status: "ordered", updated_at: new Date().toISOString() })
      .eq("store_id", profile.store_id)
      .eq("status", "open")
      .in("medicine_id", sbMedicineIds);
  }
  revalidateOrders();
  return { created };
}

const statusChangeSchema = z.object({
  poId: z.number().int().positive(),
  status: z.enum(["draft", "sent", "partial", "received", "cancelled"]),
});

export async function setPurchaseOrderStatus(input: z.input<typeof statusChangeSchema>): Promise<OrdersResult> {
  const parsed = statusChangeSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, status")
    .eq("id", parsed.data.poId)
    .eq("store_id", profile.store_id)
    .maybeSingle();
  if (!po) return { error: "notFound" };
  // "partial" / "received" come from the Receive dialog (so the quantities are recorded with them).
  if (parsed.data.status === "partial" || parsed.data.status === "received") return { error: "useReceive" };
  if (!canTransition(po.status as PoStatus, parsed.data.status)) return { error: "badTransition" };
  const { error } = await supabase
    .from("purchase_orders")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", po.id)
    .eq("store_id", profile.store_id);
  if (error) return { error: "saveFailed" };
  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: `purchase_order.${parsed.data.status}`,
    targetId: String(po.id),
    details: { from: po.status },
  });
  revalidateOrders();
  return { id: po.id as number };
}

const updatePoSchema = z.object({
  poId: z.number().int().positive(),
  expectedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notes: z.string().trim().max(1000).nullable(),
  items: z
    .array(
      z.object({
        id: z.number().int().positive(),
        quantity: qtySchema,
        rate: z.number().finite().min(0).max(99_999_999).nullable(),
      }),
    )
    .max(500),
  removeIds: z.array(z.number().int().positive()).max(500).default([]),
});

/** Edit a DRAFT purchase order: quantities, rates, expected date, notes, and remove lines. */
export async function updateDraftPurchaseOrder(input: z.input<typeof updatePoSchema>): Promise<OrdersResult> {
  const parsed = updatePoSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, status")
    .eq("id", parsed.data.poId)
    .eq("store_id", profile.store_id)
    .maybeSingle();
  if (!po) return { error: "notFound" };
  if (po.status !== "draft") return { error: "onlyDraftEditable" };

  const { data: existing } = await supabase
    .from("purchase_order_items")
    .select("id")
    .eq("po_id", po.id)
    .eq("store_id", profile.store_id);
  const existingIds = new Set((existing ?? []).map((r) => r.id as number));
  const removeIds = parsed.data.removeIds.filter((id) => existingIds.has(id));
  if (removeIds.length >= existingIds.size && existingIds.size > 0) return { error: "needOneLine" };

  for (const item of parsed.data.items) {
    if (!existingIds.has(item.id) || removeIds.includes(item.id)) continue;
    const { error } = await supabase
      .from("purchase_order_items")
      .update({ ordered_qty: item.quantity, rate: item.rate })
      .eq("id", item.id)
      .eq("po_id", po.id)
      .eq("store_id", profile.store_id);
    if (error) return { error: "saveFailed" };
  }
  if (removeIds.length) {
    await supabase.from("purchase_order_items").delete().in("id", removeIds).eq("po_id", po.id).eq("store_id", profile.store_id);
  }
  const { error } = await supabase
    .from("purchase_orders")
    .update({ expected_on: parsed.data.expectedOn, notes: parsed.data.notes || null, updated_at: new Date().toISOString() })
    .eq("id", po.id)
    .eq("store_id", profile.store_id);
  if (error) return { error: "saveFailed" };
  await logAuditEvent({ actorId: profile.id, storeId: profile.store_id, action: "purchase_order.update", targetId: String(po.id) });
  revalidateOrders();
  return { id: po.id as number };
}

const receiveSchema = z.object({
  poId: z.number().int().positive(),
  lines: z
    .array(z.object({ id: z.number().int().positive(), receivedQty: z.coerce.number().finite().min(0).max(9_999_999) }))
    .min(1)
    .max(500),
});

/**
 * Record how much of each line has arrived (the TOTAL received so far, not an increment). Updates received_qty and the
 * PO status only: it never touches stock. Stock is added through Purchases > New purchase.
 */
export async function receivePurchaseOrder(input: z.input<typeof receiveSchema>): Promise<OrdersResult & { status?: PoStatus }> {
  const parsed = receiveSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const profile = await requireWriter();
  if (!profile) return { error: "notAllowed" };
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, status")
    .eq("id", parsed.data.poId)
    .eq("store_id", profile.store_id)
    .maybeSingle();
  if (!po) return { error: "notFound" };
  if (po.status !== "sent" && po.status !== "partial") return { error: "notReceivable" };

  const { data: items } = await supabase
    .from("purchase_order_items")
    .select("id, ordered_qty, received_qty")
    .eq("po_id", po.id)
    .eq("store_id", profile.store_id);
  if (!items?.length) return { error: "notFound" };
  const incoming = new Map(parsed.data.lines.map((l) => [l.id, l.receivedQty]));
  for (const id of incoming.keys()) if (!items.some((i) => i.id === id)) return { error: "invalidInput" };

  const after: Array<{ orderedQty: number; receivedQty: number }> = [];
  for (const item of items) {
    const receivedQty = incoming.has(item.id as number) ? incoming.get(item.id as number)! : Number(item.received_qty);
    after.push({ orderedQty: Number(item.ordered_qty), receivedQty });
    if (receivedQty !== Number(item.received_qty)) {
      const { error } = await supabase
        .from("purchase_order_items")
        .update({ received_qty: receivedQty })
        .eq("id", item.id)
        .eq("store_id", profile.store_id);
      if (error) return { error: "saveFailed" };
    }
  }
  const status = statusAfterReceive(after);
  const { error } = await supabase
    .from("purchase_orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", po.id)
    .eq("store_id", profile.store_id);
  if (error) return { error: "saveFailed" };
  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "purchase_order.receive",
    targetId: String(po.id),
    details: { status },
  });
  revalidateOrders();
  return { id: po.id as number, status };
}
