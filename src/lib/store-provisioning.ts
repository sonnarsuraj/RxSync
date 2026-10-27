import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { TRIAL_DAYS } from "@/lib/trial-clock";

// Shared by signup.ts (password signup, creates the auth user itself first)
// and onboarding.ts (Google signup, the auth user already exists) — the
// store+profile creation that follows was previously copy-pasted
// identically in both, risking the trial length, default role, or rollback
// behavior drifting between the two entry points without anyone noticing.
// Deliberately scoped to just this piece, not user creation/deletion —
// signup.ts and onboarding.ts differ in whether they own the auth user's
// lifecycle at all, so each still handles its own createUser/deleteUser
// and rollback-on-failure around this call.
export type ProvisionOwnerStoreParams = {
  userId: string;
  storeName: string;
  ownerFullName: string;
  phone?: string | null;
};

export type ProvisionOwnerStoreResult =
  | { success: true; storeId: number }
  | { success: false; error: "storeCreationFailed" | "profileCreationFailed" };

export async function provisionOwnerStore(params: ProvisionOwnerStoreParams): Promise<ProvisionOwnerStoreResult> {
  const admin = createAdminClient();
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DAYS);

  const { data: store, error: storeError } = await admin
    .from("stores")
    .insert({
      name: params.storeName,
      phone: params.phone || null,
      subscription_status: "trial",
      trial_ends_at: trialEndsAt.toISOString(),
      created_by: params.userId,
    })
    .select("id")
    .single();

  if (storeError || !store) {
    return { success: false, error: "storeCreationFailed" };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: params.userId,
    store_id: store.id,
    role: "owner",
    full_name: params.ownerFullName,
    phone: params.phone || null,
  });

  if (profileError) {
    await admin.from("stores").delete().eq("id", store.id);
    return { success: false, error: "profileCreationFailed" };
  }

  return { success: true, storeId: store.id };
}
