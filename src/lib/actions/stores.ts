"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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
  fields?: Record<string, unknown>;
};

function generateTemporaryPassword() {
  // 16 random bytes -> base64url, trimmed to a length that's easy to read
  // aloud/type but still well above any reasonable brute-force floor.
  return randomBytes(16).toString("base64url").slice(0, 20);
}

export async function createStore(
  _prevState: CreateStoreState,
  formData: FormData,
): Promise<CreateStoreState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated", fields: Object.fromEntries(formData) };
  }

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (callerProfile?.role !== "platform_admin") {
    return { error: "notAuthorized", fields: Object.fromEntries(formData) };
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
    return { error: firstZodErrorCode(parsed.error), fields: Object.fromEntries(formData) };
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
    return { error: "ownerCreationFailed", fields: Object.fromEntries(formData) };
  }

  const { data: store, error: storeError } = await admin
    .from("stores")
    .insert({
      name: storeName,
      gstin: gstin || null,
      phone: phone || null,
      address: address || null,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (storeError || !store) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    return { error: "storeCreationFailed", fields: Object.fromEntries(formData) };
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
    return { error: "ownerCreationFailed", fields: Object.fromEntries(formData) };
  }

  revalidatePath("/admin");

  return {
    success: { storeName, ownerEmail, temporaryPassword },
  };
}
