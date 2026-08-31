"use server";

import "server-only";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { phoneSchema, gstinSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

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

  await logAuditEvent({
    actorId: user.id,
    storeId: parsed.data.storeId,
    action: "admin.store_updated",
    targetId: String(parsed.data.storeId),
    details: {
      plan: parsed.data.plan,
      subscription_status: parsed.data.subscription_status,
      is_active: parsed.data.is_active,
    },
  });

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
    password: strongPasswordSchema,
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

  await logAuditEvent({
    actorId: user.id,
    storeId: parsed.data.storeId,
    action: "admin.owner_password_reset",
    targetId: ownerProfile.id,
    details: { ownerEmail: updatedUser.user.email },
  });

  return {
    success: {
      ownerEmail: updatedUser.user.email || "Unknown Email",
    },
  };
}

export async function quickUpdateStorePlan(storeId: number, plan: "pro" | "free") {
  if (plan !== "pro" && plan !== "free") return { error: "updateFailed" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "notAuthenticated" };

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "platform_admin") {
    return { error: "notAuthorized" };
  }

  const admin = createAdminClient();
  // subscription_status is always "active" here regardless of tier — "trial" has its
  // own trial_ends_at expiry semantics (see getAccountAccessBlock), so reusing it for a
  // manually-assigned Free plan would instantly lock out any store whose original trial
  // window has already passed instead of leaving them on a working free tier.
  const { error } = await admin
    .from("stores")
    .update({ plan, subscription_status: "active" })
    .eq("id", storeId);

  if (error) return { error: "updateFailed" };

  await logAuditEvent({
    actorId: user.id,
    storeId,
    action: "admin.quick_plan_update",
    targetId: String(storeId),
    details: { plan },
  });

  revalidatePath("/admin/stores");
  return { success: true };
}

export async function quickToggleStoreActive(storeId: number, isActive: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "notAuthenticated" };

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "platform_admin") {
    return { error: "notAuthorized" };
  }

  const admin = createAdminClient();
  // subscription_status must move together with is_active (see GRANTS_ACCESS in
  // edit-store-dialog.tsx / getAccountAccessBlock in lib/auth/account-access.ts):
  // a store suspended via the Edit Store dialog or the bulk "Suspend" action has
  // subscription_status='suspended', which blocks access unconditionally regardless
  // of is_active — toggling is_active alone would leave "Reactivate" doing nothing
  // for any store suspended through those paths. Mirrors bulkUpdateStatus's convention.
  const { error } = await admin
    .from("stores")
    .update({ is_active: isActive, subscription_status: isActive ? "active" : "suspended" })
    .eq("id", storeId);

  if (error) return { error: "updateFailed" };

  await logAuditEvent({
    actorId: user.id,
    storeId,
    action: "admin.quick_status_toggle",
    targetId: String(storeId),
    details: { isActive },
  });

  revalidatePath("/admin/stores");
  return { success: true };
}
