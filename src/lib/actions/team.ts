"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { phoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { getPlanLimits } from "@/lib/plans";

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

  // The 6-month package has no staff logins. Checked here, not just by hiding the button,
  // so a direct call to this action can't create one either. An impersonating platform
  // admin is exempt (support access), like everywhere else.
  if (caller.role === "owner") {
    const store = caller.store ?? (await getCurrentStore());
    if (!getPlanLimits(store).staffLogins) {
      return { error: "Staff logins are part of the 12-month plan. Switch plans to add team members." };
    }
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
    // Don't leave a login with no profile behind: it would block re-using that email.
    await admin.auth.admin.deleteUser(newUser.user.id);
    return { error: "Failed to link staff member to store profile.", fields: rawFields };
  }

  await logAuditEvent({
    actorId: caller.id,
    storeId: caller.store_id,
    action: "team.member_added",
    targetId: newUser.user.id,
    details: { fullName: parsed.data.fullName, role: parsed.data.role },
  });

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function toggleTeamMemberStatus(memberId: string, currentStatus: boolean) {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id || (caller.role !== "owner" && caller.role !== "platform_admin")) {
    return { error: "Only store owners can manage team status." };
  }

  // Re-activating a staff login on the 6-month package would bring back a login the plan
  // doesn't include (those sessions are refused anyway). Deactivating is always allowed.
  if (!currentStatus && caller.role === "owner") {
    const store = caller.store ?? (await getCurrentStore());
    if (!getPlanLimits(store).staffLogins) {
      return { error: "Staff logins are part of the 12-month plan." };
    }
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ is_active: !currentStatus })
    .eq("id", memberId)
    .eq("store_id", caller.store_id)
    .neq("role", "owner")
    .select("id");

  if (error || !data || data.length === 0) return { error: "Failed to update staff member status." };

  // is_active is enforced by the database (private.current_store_id), but also ban the auth
  // user so a deactivated login can't mint new tokens; reactivating lifts the ban.
  await admin.auth.admin.updateUserById(memberId, { ban_duration: currentStatus ? "876000h" : "none" });

  await logAuditEvent({
    actorId: caller.id,
    storeId: caller.store_id,
    action: currentStatus ? "team.member_deactivated" : "team.member_reactivated",
    targetId: memberId,
  });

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

const updateTeamMemberSchema = z.object({
  memberId: z.string().uuid(),
  fullName: z.string().trim().min(1, "Name is required").max(100),
  role: z.enum(["pharmacist", "accountant", "staff"]),
});

// Owner-only, same gate as toggleTeamMemberStatus. Never touches an owner
// row (the .neq below) — ownership isn't something a role dropdown should
// be able to hand out or take away.
export async function updateTeamMember(input: z.infer<typeof updateTeamMemberSchema>) {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id || (caller.role !== "owner" && caller.role !== "platform_admin")) {
    return { error: "Only store owners can manage team members." };
  }

  const parsed = updateTeamMemberSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ full_name: parsed.data.fullName, role: parsed.data.role })
    .eq("id", parsed.data.memberId)
    .eq("store_id", caller.store_id)
    .neq("role", "owner")
    .select("id");

  if (error || !data || data.length === 0) return { error: "Failed to update team member." };

  await logAuditEvent({
    actorId: caller.id,
    storeId: caller.store_id,
    action: "team.member_updated",
    targetId: parsed.data.memberId,
    details: { fullName: parsed.data.fullName, role: parsed.data.role },
  });

  revalidatePath("/dashboard/settings");
  return { success: true };
}
