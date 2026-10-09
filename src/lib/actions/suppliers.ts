"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { phoneSchema, gstinSchema, firstZodErrorCode } from "@/lib/validators";

const supplierSchema = z.object({
  name: z.string().trim().min(1),
  contactPerson: z.string().trim().optional(),
  phone: phoneSchema,
  gstNo: gstinSchema,
  address: z.string().trim().optional(),
});

export type SupplierFormState = {
  error?: string;
  success?: boolean | { id: number; name: string };
  fields?: any;
};

function parseSupplierForm(formData: FormData) {
  return supplierSchema.safeParse({
    name: formData.get("name"),
    contactPerson: formData.get("contactPerson") || undefined,
    phone: formData.get("phone") || undefined,
    gstNo: formData.get("gstNo") || undefined,
    address: formData.get("address") || undefined,
  });
}

export async function createSupplier(
  _prevState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseSupplierForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();

  // Matching on name AND phone together — same reasoning as customers: a
  // shared phone number plus an exact name match is only ever the same
  // supplier entered twice, never a coincidence between two different ones.
  if (parsed.data.phone) {
    const { data: possibleDuplicate } = await supabase
      .from("suppliers")
      .select("id")
      .eq("phone", parsed.data.phone)
      .ilike("name", parsed.data.name)
      .maybeSingle();
    if (possibleDuplicate) return { error: "duplicateSupplier", fields };
  }

  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      name: parsed.data.name,
      contact_person: parsed.data.contactPerson || null,
      phone: parsed.data.phone || null,
      gst_no: parsed.data.gstNo || null,
      address: parsed.data.address || null,
    })
    .select("id, name")
    .single();

  if (error || !data) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/suppliers");
  return { success: data };
}

export async function updateSupplier(
  supplierId: number,
  _prevState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseSupplierForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const { error } = await supabase
    .from("suppliers")
    .update({
      name: parsed.data.name,
      contact_person: parsed.data.contactPerson || null,
      phone: parsed.data.phone || null,
      gst_no: parsed.data.gstNo || null,
      address: parsed.data.address || null,
    })
    .eq("id", supplierId);

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/suppliers");
  return { success: true };
}

export async function deleteSupplier(supplierId: number) {
  const supabase = await createClient();

  // supplier_payable_transactions cascades on supplier delete (purchases
  // themselves are ON DELETE RESTRICT and already block this, but a supplier
  // with only a manual ledger adjustment and no purchases yet has no such
  // protection) — deleting would silently erase the whole payable history
  // with nothing beyond a generic "delete this supplier?" confirmation.
  const { count } = await supabase
    .from("supplier_payable_transactions")
    .select("id", { count: "exact", head: true })
    .eq("supplier_id", supplierId);
  if (count && count > 0) {
    return { error: "hasLedgerHistory" };
  }

  const { error } = await supabase.from("suppliers").delete().eq("id", supplierId);
  revalidatePath("/dashboard/suppliers");
  return { error: error ? "deleteFailed" : undefined };
}

const supplierPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  note: z.string().trim().optional(),
});

export type SupplierPaymentFormState = { error?: string; success?: boolean; fields?: any };

export async function recordSupplierPayment(
  supplierId: number,
  _prevState: SupplierPaymentFormState,
  formData: FormData,
): Promise<SupplierPaymentFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = supplierPaymentSchema.safeParse({
    amount: formData.get("amount"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const profile = await getCurrentProfile();
  if (!profile) return { error: "notAuthenticated", fields };
  // Paying a supplier is cash going out: owner, pharmacist or accountant only
  // (the supplier_payable_transactions insert policy enforces the same).
  if (!["owner", "pharmacist", "accountant"].includes(profile.role)) return { error: "notAuthorized", fields };

  const supabase = await createClient();
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("store_id")
    .eq("id", supplierId)
    .single();
  if (!supplier || supplier.store_id !== profile.store_id) return { error: "saveFailed", fields };

  const { error } = await supabase.from("supplier_payable_transactions").insert({
    store_id: supplier.store_id,
    supplier_id: supplierId,
    type: "payment",
    amount: -parsed.data.amount,
    note: parsed.data.note || null,
    created_by: profile.id,
  });

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/suppliers");
  revalidatePath(`/dashboard/suppliers/${supplierId}`);
  return { success: true };
}

export type SupplierPaymentOption = {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
};

// Feeds the nav's quick-payment search dialog. Explicit store_id filter
// (not RLS-only) — see the equivalent gotcha already worked around in
// suppliers/page.tsx: without it, an impersonating platform_admin would see
// every store's suppliers mixed together.
export async function getSuppliersForPayment(): Promise<SupplierPaymentOption[]> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("suppliers")
    .select("id, name, phone, payable_balance")
    .eq("store_id", profile.store_id)
    .order("name");

  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    balance: s.payable_balance,
  }));
}
