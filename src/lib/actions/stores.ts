"use server";

import { formFields } from "@/lib/utils";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { phoneSchema, gstinSchema, firstZodErrorCode } from "@/lib/validators";

const createStoreSchema = z.object({
  storeName: z.string().trim().min(1),
  gstin: gstinSchema,
  phone: phoneSchema,
  address: z.string().trim().optional(),
  ownerFullName: z.string().trim().min(1),
  ownerEmail: z.string().trim().email(),
});

export type CreateStoreState = {
  error?: string;
  success?: {
    storeName: string;
    ownerEmail: string;
    temporaryPassword: string;
  };
  fields?: Record<string, string>;
};

function generateTemporaryPassword() {
  // Use hex instead of base64url so there are no hyphens/underscores,
  // making it trivial for the user to double-click and copy exactly.
  // 12 bytes = 24 hex characters.
  return randomBytes(12).toString("hex");
}

export async function createStore(
  _prevState: CreateStoreState,
  formData: FormData,
): Promise<CreateStoreState> {
  const callerProfile = await getCurrentProfile();
  if (!callerProfile) {
    return { error: "notAuthenticated", fields: formFields(formData) };
  }
  if (callerProfile.role !== "platform_admin") {
    return { error: "notAuthorized", fields: formFields(formData) };
  }

  const parsed = createStoreSchema.safeParse({
    storeName: formData.get("storeName"),
    gstin: formData.get("gstin") || undefined,
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    ownerFullName: formData.get("ownerFullName"),
    ownerEmail: formData.get("ownerEmail"),
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields: formFields(formData) };
  }

  const { storeName, gstin, phone, address, ownerFullName, ownerEmail } =
    parsed.data;

  const admin = createAdminClient();
  const temporaryPassword = generateTemporaryPassword();

  const { data: createdUser, error: createUserError } =
    await admin.auth.admin.createUser({
      email: ownerEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: ownerFullName },
    });

  if (createUserError || !createdUser.user) {
    return { error: "ownerCreationFailed", fields: formFields(formData) };
  }

  const { data: store, error: storeError } = await admin
    .from("stores")
    .insert({
      name: storeName,
      gstin: gstin || null,
      phone: phone || null,
      address: address || null,
      created_by: callerProfile.id,
    })
    .select("id")
    .single();

  if (storeError || !store) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    return { error: "storeCreationFailed", fields: formFields(formData) };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: createdUser.user.id,
    store_id: store.id,
    role: "owner",
    full_name: ownerFullName,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    await admin.from("stores").delete().eq("id", store.id);
    return { error: "ownerCreationFailed", fields: formFields(formData) };
  }

  revalidatePath("/admin");

  return {
    success: { storeName, ownerEmail, temporaryPassword },
  };
}
