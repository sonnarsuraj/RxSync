import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  store_id: number | null;
  role: "platform_admin" | "owner" | "pharmacist" | "accountant" | "staff";
  full_name: string;
  phone: string | null;
  is_active: boolean;
};

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, store_id, role, full_name, phone, is_active")
    .eq("id", user.id)
    .single();

  return data;
});

export function canEditInventory(role: Profile["role"]) {
  return role === "owner" || role === "pharmacist";
}
