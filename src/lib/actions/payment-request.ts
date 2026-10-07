"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getAppBaseUrl } from "@/lib/app-url";
import { createPayToken } from "@/lib/pay-link";

// "Request payment" for an udhaar customer: a signed link to their pay page.
// Any store member who can see the customer can send it (RLS on customers
// scopes the lookup to the caller's own store).
export async function createPaymentRequestLink(
  customerId: number,
): Promise<{ url?: string; storeName?: string; balance?: number; error?: string }> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !Number.isInteger(customerId)) return { error: "notAllowed" };
  const supabase = await createClient();
  const [{ data: customer }, { data: store }] = await Promise.all([
    supabase.from("customers").select("id, store_id, credit_balance").eq("id", customerId).maybeSingle<{ id: number; store_id: number; credit_balance: number }>(),
    supabase.from("stores").select("name").eq("id", profile.store_id).maybeSingle<{ name: string }>(),
  ]);
  if (!customer || customer.store_id !== profile.store_id) return { error: "notAllowed" };
  return {
    url: `${getAppBaseUrl()}/pay/${createPayToken(profile.store_id, customer.id)}`,
    storeName: store?.name ?? "",
    balance: Number(customer.credit_balance),
  };
}
