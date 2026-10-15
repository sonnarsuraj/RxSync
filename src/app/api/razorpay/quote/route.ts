import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getBillingState } from "@/lib/billing-quote";

// What buying each package would cost this store right now (credit for an upgrade, new end date...).
// Display only: create-order recomputes everything itself.
export async function GET() {
  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (profile.role !== "owner" || !profile.store_id) {
    return Response.json({ error: "Only the store owner can pay for the subscription." }, { status: 403 });
  }
  const state = await getBillingState(profile.store_id);
  if (!state) return Response.json({ error: "Store not found." }, { status: 404 });
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}
