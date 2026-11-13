"use server";

import { formFields } from "@/lib/utils";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { phoneSchema, gstinSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

const profileSchema = z.object({
  fullName: z.string().trim().min(1),
  phone: phoneSchema,
});

export type ProfileFormState = { error?: string; success?: boolean; fields?: Record<string, string>; };

export async function updateProfile(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone || null,
    })
    .eq("id", user.id);

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/settings");
  return { success: true };
}

const passwordSchema = z
  .object({
    newPassword: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

export type PasswordFormState = { error?: string; success?: boolean; fields?: Record<string, string>; };

export async function updatePassword(
  _prevState: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = passwordSchema.safeParse({
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues.find(
      (i) => i.message === "passwordTooShort" || i.message === "passwordWeak" || i.message === "passwordsDoNotMatch",
    );
    return { error: issue?.message ?? "invalidInput", fields };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (error) return { error: "saveFailed", fields };

  if (user) {
    await logAuditEvent({
      actorId: user.id,
      action: "auth.password_changed",
      details: { email: user.email },
    });
  }

  return { success: true };
}

const storeDetailsSchema = z.object({
  storeName: z.string().trim().min(1),
  gstin: gstinSchema,
  phone: phoneSchema,
  address: z.string().trim().optional(),
  drugLicenseNo: z.string().trim().max(120).optional(),
});

// Invoice wording lives on its own Settings page and saves separately, so
// saving store details can never blank it (and vice versa).
const invoiceTextSchema = z.object({
  invoiceTitle: z.string().trim().optional(),
  invoiceFooterText: z.string().trim().optional(),
  invoiceNotes: z.string().trim().optional(),
  bankDetails: z.string().trim().optional(),
});

export type StoreDetailsFormState = { error?: string; success?: boolean; fields?: Record<string, string>; };

export async function updateStoreDetails(
  _prevState: StoreDetailsFormState,
  formData: FormData,
): Promise<StoreDetailsFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = storeDetailsSchema.safeParse({
    storeName: formData.get("storeName"),
    gstin: formData.get("gstin") || undefined,
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    drugLicenseNo: formData.get("drugLicenseNo") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role, store_id")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "owner" || !callerProfile.store_id) {
    return { error: "notAuthorized", fields };
  }

  // profiles/stores RLS has no owner-scoped UPDATE policy on `stores` yet, so
  // this uses the service-role client with the authorization check above
  // standing in for RLS — the same pattern src/lib/actions/admin-stores.ts
  // uses for platform_admin, just scoped to the caller's own store here.
  const admin = createAdminClient();
  const { error } = await admin
    .from("stores")
    .update({
      name: parsed.data.storeName,
      gstin: parsed.data.gstin || null,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      drug_license_no: parsed.data.drugLicenseNo || null,
    })
    .eq("id", callerProfile.store_id);

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function updateInvoiceText(
  _prevState: StoreDetailsFormState,
  formData: FormData,
): Promise<StoreDetailsFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = invoiceTextSchema.safeParse({
    invoiceTitle: formData.get("invoiceTitle") || undefined,
    invoiceFooterText: formData.get("invoiceFooterText") || undefined,
    invoiceNotes: formData.get("invoiceNotes") || undefined,
    bankDetails: formData.get("bankDetails") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role, store_id")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "owner" || !callerProfile.store_id) {
    return { error: "notAuthorized", fields };
  }

  // Same service-role + explicit owner check as updateStoreDetails above.
  const admin = createAdminClient();
  const { error } = await admin
    .from("stores")
    .update({
      invoice_title: parsed.data.invoiceTitle || null,
      invoice_footer_text: parsed.data.invoiceFooterText || null,
      invoice_notes: parsed.data.invoiceNotes || null,
      bank_details: parsed.data.bankDetails || null,
    })
    .eq("id", callerProfile.store_id);

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/settings");
  return { success: true };
}
