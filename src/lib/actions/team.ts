"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { phoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";

const addTeamMemberSchema = z.object({
  fullName: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Invalid email address"),
  phone: phoneSchema,
  role: z.enum(["pharmacist", "accountant", "staff"]),
  password: strongPasswordSchema,
});

export type AddTeamMemberState = {
  error?: string;
  success?: boolean;
  fields?: any;
};

export async function addTeamMember(
  _prevState: AddTeamMemberState,
  formData: FormData,
): Promise<AddTeamMemberState> {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id || (caller.role !== "owner" && caller.role !== "platform_admin")) {
    return { error: "Only store owners can manage team staff members." };
  }

  const rawFields = Object.fromEntries(formData.entries());
  const parsed = addTeamMemberSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    role: formData.get("role"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields: rawFields };
  }

  const admin = createAdminClient();

  // Create user in Auth
  const { data: newUser, error: authError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.fullName,
    },
  });

  if (authError || !newUser?.user) {
    return { error: authError?.message || "Failed to create user account.", fields: rawFields };
  }

  // Upsert profile linked to caller's store_id with selected role
  const { error: profileError } = await admin.from("profiles").upsert({
    id: newUser.user.id,
    store_id: caller.store_id,
    role: parsed.data.role,
    full_name: parsed.data.fullName,
    phone: parsed.data.phone || null,
    is_active: true,
  });

  if (profileError) {
    return { error: "Failed to link staff member to store profile.", fields: rawFields };
  }

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function toggleTeamMemberStatus(memberId: string, currentStatus: boolean) {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id || (caller.role !== "owner" && caller.role !== "platform_admin")) {
    return { error: "Only store owners can manage team status." };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ is_active: !currentStatus })
    .eq("id", memberId)
    .eq("store_id", caller.store_id);

  if (error) return { error: "Failed to update staff member status." };

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function getStoreTeamMembers() {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active")
    .eq("store_id", caller.store_id)
    .order("full_name", { ascending: true });

  return data || [];
}
