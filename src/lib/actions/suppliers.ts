"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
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
  fields?: Record<string, unknown>;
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
  const fields = Object.fromEntries(formData.entries());
  const parsed = parseSupplierForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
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
  const fields = Object.fromEntries(formData.entries());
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
  const { error } = await supabase.from("suppliers").delete().eq("id", supplierId);
  revalidatePath("/dashboard/suppliers");
  return { error: error ? "deleteFailed" : undefined };
}
