"use server";

import "server-only";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { phoneSchema, gstinSchema, firstZodErrorCode } from "@/lib/validators";

const updateStoreSchema = z.object({
  storeId: z.number().int().positive(),
  storeName: z.string().trim().min(1),
  gstin: gstinSchema,
  phone: phoneSchema,
  address: z.string().trim().optional(),
  plan: z.string().min(1),
  subscription_status: z.string().min(1),
  is_active: z.boolean(),
});

export type UpdateStoreState = {
  error?: string;
  success?: boolean;
  fields?: any;
};

export async function updateStore(
  _prevState: UpdateStoreState,
  formData: FormData,
): Promise<UpdateStoreState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated", fields };
  }

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "platform_admin") {
    return { error: "notAuthorized", fields };
  }

  const parsed = updateStoreSchema.safeParse({
    storeId: Number(formData.get("storeId")),
    storeName: formData.get("storeName"),
    gstin: formData.get("gstin") || undefined,
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    plan: formData.get("plan"),
    subscription_status: formData.get("subscription_status"),
    is_active: formData.get("is_active") === "true",
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("stores")
    .update({
      name: parsed.data.storeName,
      gstin: parsed.data.gstin || null,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      plan: parsed.data.plan,
      subscription_status: parsed.data.subscription_status,
      is_active: parsed.data.is_active,
    })
    .eq("id", parsed.data.storeId);

  if (error) {
    return { error: "storeUpdateFailed", fields };
  }

  revalidatePath("/admin");
  return { success: true };
}

export type ResetPasswordState = {
  error?: string;
  success?: {
    ownerEmail: string;
  };
  fields?: any;
};

const updateStoreOwnerPasswordSchema = z
  .object({
    storeId: z.number().int().positive(),
    password: z.string().min(6, "passwordTooShort").max(72),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

export async function updateStoreOwnerPassword(
  _prevState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated", fields };
  }

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "platform_admin") {
    return { error: "notAuthorized", fields };
  }

  const parsed = updateStoreOwnerPasswordSchema.safeParse({
    storeId: Number(formData.get("storeId")),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const admin = createAdminClient();

  // Find the owner profile for this store
  const { data: ownerProfile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("store_id", parsed.data.storeId)
    .eq("role", "owner")
    .single();

  if (profileError || !ownerProfile) {
    return { error: "ownerNotFound", fields };
  }

  const { data: updatedUser, error: updateError } = await admin.auth.admin.updateUserById(
    ownerProfile.id,
    { password: parsed.data.password }
  );

  if (updateError || !updatedUser.user) {
    return { error: "passwordResetFailed", fields };
  }

  return {
    success: {
      ownerEmail: updatedUser.user.email || "Unknown Email",
    },
  };
}
