"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const medicineSchema = z.object({
  name: z.string().trim().min(1),
  genericName: z.string().trim().optional(),
  company: z.string().trim().optional(),
  category: z.string().trim().optional(),
  hsnCode: z.string().trim().optional(),
  gstPercent: z.coerce.number().min(0).max(100),
  packSize: z.coerce.number().int().min(1),
  unitLabel: z.string().trim().min(1),
  secondaryPackSize: z.coerce.number().int().min(1).optional(),
  secondaryUnitLabel: z.string().trim().optional(),
  sellingPrice: z.coerce.number().min(0),
  barcode: z.string().trim().optional(),
  reorderLevel: z.coerce.number().int().min(0),
  prescriptionRequired: z.coerce.boolean(),
});

export type MedicineFormState = {
  error?: string;
  success?: boolean | { id: number; name: string; unit_label: string; gst_percent: number };
  fields?: any;
};

function parseMedicineForm(formData: FormData) {
  return medicineSchema.safeParse({
    name: formData.get("name"),
    genericName: formData.get("genericName") || undefined,
    company: formData.get("company") || undefined,
    category: formData.get("category") || undefined,
    hsnCode: formData.get("hsnCode") || undefined,
    gstPercent: formData.get("gstPercent") || 0,
    packSize: formData.get("packSize") || 1,
    unitLabel: formData.get("unitLabel") || "unit",
    secondaryPackSize: formData.get("secondaryPackSize") || undefined,
    secondaryUnitLabel: formData.get("secondaryUnitLabel") || undefined,
    sellingPrice: formData.get("sellingPrice") || 0,
    barcode: formData.get("barcode") || undefined,
    reorderLevel: formData.get("reorderLevel") || 0,
    prescriptionRequired: formData.get("prescriptionRequired") === "on",
  });
}

export async function createMedicine(
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("medicines")
    .insert({
      name: d.name,
      generic_name: d.genericName || null,
      company: d.company || null,
      category: d.category || null,
      hsn_code: d.hsnCode || null,
      gst_percent: d.gstPercent,
      pack_size: d.packSize,
      unit_label: d.unitLabel,
      secondary_pack_size: d.secondaryPackSize || null,
      secondary_unit_label: d.secondaryUnitLabel || null,
      selling_price: d.sellingPrice,
      barcode: d.barcode || null,
      reorder_level: d.reorderLevel,
      prescription_required: d.prescriptionRequired,
    })
    .select("id, name, unit_label, gst_percent")
    .single();

  if (error || !data) {
    return {
      error: error?.code === "23505" ? "duplicateBarcode" : "saveFailed",
      fields,
    };
  }

  revalidatePath("/dashboard/inventory");
  return { success: data };
}

export async function updateMedicine(
  medicineId: number,
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("medicines")
    .update({
      name: d.name,
      generic_name: d.genericName || null,
      company: d.company || null,
      category: d.category || null,
      hsn_code: d.hsnCode || null,
      gst_percent: d.gstPercent,
      pack_size: d.packSize,
      unit_label: d.unitLabel,
      secondary_pack_size: d.secondaryPackSize || null,
      secondary_unit_label: d.secondaryUnitLabel || null,
      selling_price: d.sellingPrice,
      barcode: d.barcode || null,
      reorder_level: d.reorderLevel,
      prescription_required: d.prescriptionRequired,
    })
    .eq("id", medicineId);

  if (error) {
    return {
      error: error.code === "23505" ? "duplicateBarcode" : "saveFailed",
      fields,
    };
  }

  revalidatePath("/dashboard/inventory");
  return { success: true };
}

export async function deactivateMedicine(medicineId: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("medicines")
    .update({ is_active: false })
    .eq("id", medicineId);
  revalidatePath("/dashboard/inventory");
  return { error: error ? "deleteFailed" : undefined };
}
