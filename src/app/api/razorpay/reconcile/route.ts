import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { reconcileStoreOrders } from "@/lib/razorpay-reconcile";
import { isSupportedLocale } from "@/i18n/config";

// Self-healing: "I paid but the plan did not change" (tab closed, network dropped, activation failed).
// The screen calls this when it opens and after a failed confirmation. Throttled per order inside
// reconcileStoreOrders so an abandoned order is not re-checked on every visit.
export async function POST() {
  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (profile.role !== "owner" || !profile.store_id) return Response.json({ activated: [] });

  const localeCookie = (await cookies()).get("locale")?.value;
  const locale = isSupportedLocale(localeCookie) ? localeCookie : undefined;
  const activated = await reconcileStoreOrders(profile.store_id, { locale });
  return Response.json({ activated }, { headers: { "Cache-Control": "no-store" } });
}
