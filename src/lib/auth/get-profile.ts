import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export type Profile = {
  id: string;
  store_id: number | null;
  role: "platform_admin" | "owner" | "pharmacist" | "accountant" | "staff";
  full_name: string;
  phone: string | null;
  is_active: boolean;
};

export const getCurrentProfile = cache(async (skipImpersonation = false): Promise<Profile | null> => {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;

    const { data } = await supabase
      .from("profiles")
      .select("id, store_id, role, full_name, phone, is_active")
      .eq("id", user.id)
      .single();

    if (data?.role === "platform_admin" && !skipImpersonation) {
      const cookieStore = await cookies();
      const impersonated = cookieStore.get("impersonated_store_id")?.value;
      if (impersonated) {
        return {
          ...data,
          store_id: parseInt(impersonated, 10),
        };
      }
    }

    return data;
  } catch {
    return null;
  }
});

export function canEditInventory(role: Profile["role"]) {
  return role === "owner" || role === "pharmacist";
}
