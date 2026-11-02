"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { phoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { getPlanLimits } from "@/lib/plans";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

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
  fields?: Record<string, string>;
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

  // Only text values are echoed back into the form (a File entry can't be a defaultValue).
  const rawFields: Record<string, string> = Object.fromEntries(
    [...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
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

// `withInsights` (owner only) adds last sign-in, login email and today's bills. It costs one auth lookup per person plus
// a sales query, so only the Team tab asks for it, not every Settings page.
export async function getStoreTeamMembers({ withInsights: wantInsights = false }: { withInsights?: boolean } = {}) {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active")
    .eq("store_id", caller.store_id)
    .order("full_name", { ascending: true });

  const members = data || [];
  const withInsights = wantInsights && (caller.role === "owner" || caller.role === "platform_admin");
  if (!withInsights || members.length === 0) {
    return members.map((m) => ({ ...m, email: null as string | null, lastSignIn: null as string | null, todayBills: 0, todaySales: 0 }));
  }

  // Owner-only extras: the login email and last sign-in (from the auth records) and what each person billed today.
  // Every lookup is best effort: if one fails the card simply shows less, it never blocks the list.
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const todayStartUtc = new Date(Date.parse(`${istNow.toISOString().slice(0, 10)}T00:00:00Z`) - 5.5 * 3600 * 1000).toISOString();
  const admin = createAdminClient();
  const storeId = caller.store_id;
  const [authInfo, sales] = await Promise.all([
    Promise.all(
      members.map(async (m) => {
        try {
          const { data: u } = await admin.auth.admin.getUserById(m.id);
          return [m.id, { email: u.user?.email ?? null, lastSignIn: u.user?.last_sign_in_at ?? null }] as const;
        } catch {
          return [m.id, { email: null, lastSignIn: null }] as const;
        }
      }),
    ),
    fetchAllRows<{ user_id: string; total: number }>((from, to) =>
      supabase
        .from("sales")
        .select("user_id, total")
        .eq("store_id", storeId)
        .eq("status", "completed")
        .gte("sale_date", todayStartUtc)
        .order("id")
        .range(from, to),
    ).catch(() => ({ data: [] as { user_id: string; total: number }[], error: null })),
  ]);

  const auth = new Map(authInfo);
  const byUser = new Map<string, { bills: number; total: number }>();
  for (const s of sales.data) {
    const cur = byUser.get(s.user_id) ?? { bills: 0, total: 0 };
    cur.bills += 1;
    cur.total += Number(s.total) || 0;
    byUser.set(s.user_id, cur);
  }

  return members.map((m) => ({
    ...m,
    email: auth.get(m.id)?.email ?? null,
    lastSignIn: auth.get(m.id)?.lastSignIn ?? null,
    todayBills: byUser.get(m.id)?.bills ?? 0,
    todaySales: byUser.get(m.id)?.total ?? 0,
  }));
}

const updateTeamMemberSchema = z.object({
  memberId: z.string().uuid(),
  fullName: z.string().trim().min(1, "Name is required").max(100),
  role: z.enum(["pharmacist", "accountant", "staff"]),
  // Blank clears the number; leaving it out keeps what is saved.
  phone: phoneSchema,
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
    .update({
      full_name: parsed.data.fullName,
      role: parsed.data.role,
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone || null } : {}),
    })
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

const resetPasswordSchema = z.object({
  memberId: z.string().uuid(),
  password: strongPasswordSchema,
});

// Owner-only. Lets an owner recover a staff login whose password was forgotten, without the
// member needing the store's mailbox. Never touches an owner row, and the member must belong
// to the caller's own store.
export async function resetTeamMemberPassword(input: z.infer<typeof resetPasswordSchema>) {
  const caller = await getCurrentProfile();
  if (!caller || !caller.store_id || (caller.role !== "owner" && caller.role !== "platform_admin")) {
    return { error: "Only store owners can manage team members." };
  }

  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    const code = parsed.error.issues[0]?.message;
    return {
      error:
        code === "passwordTooShort"
          ? "Password must be at least 8 characters."
          : code === "passwordWeak"
            ? "Use upper and lower case letters plus a number or symbol."
            : "Invalid input.",
    };
  }

  const admin = createAdminClient();
  const { data: member } = await admin
    .from("profiles")
    .select("id")
    .eq("id", parsed.data.memberId)
    .eq("store_id", caller.store_id)
    .neq("role", "owner")
    .maybeSingle();
  if (!member) return { error: "Team member not found." };

  const { error } = await admin.auth.admin.updateUserById(parsed.data.memberId, { password: parsed.data.password });
  if (error) return { error: "Failed to reset password." };

  await logAuditEvent({
    actorId: caller.id,
    storeId: caller.store_id,
    action: "team.member_password_reset",
    targetId: parsed.data.memberId,
  });

  return { success: true };
}
