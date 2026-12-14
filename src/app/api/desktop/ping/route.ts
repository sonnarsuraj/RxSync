import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getAccountAccessBlock } from "@/lib/auth/account-access";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const count = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < 1_000_000 ? n : null;
};

/**
 * Connection check from the Windows app (every 20 s). When signed in it also records the
 * computer's status for the owner's dashboard: ?device=<id>&pending=<n>&refused=<n>&v=<version>.
 */
export async function GET(request: Request) {
  const serverTime = new Date().toISOString();
  const profile = await getCurrentProfile(true);

  if (!profile || !profile.is_active || !profile.store_id) {
    return NextResponse.json(
      {
        ok: true,
        serverTime,
        signedIn: Boolean(profile),
        storeId: profile?.store_id ?? null,
        role: profile?.role ?? null,
        canBill: false,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const params = new URL(request.url).searchParams;
  const deviceId = params.get("device");
  const pending = count(params.get("pending"));
  const refused = count(params.get("refused"));
  if (deviceId && UUID_RE.test(deviceId) && pending !== null && refused !== null) {
    try {
      const supabase = await createClient();
      await supabase
        .from("desktop_devices")
        .update({
          pending_bills: pending,
          refused_bills: refused,
          app_version: (params.get("v") ?? "").slice(0, 20) || null,
          last_seen_at: serverTime,
        })
        .eq("id", deviceId)
        .eq("store_id", profile.store_id);
    } catch {
      // Status is a nice-to-have; never fail the connection check over it.
    }
  }

  const store = await getCurrentStore();
  const blockReason = store ? getAccountAccessBlock(store) : "suspended";
  const canBill =
    blockReason === null &&
    (profile.role === "owner" || profile.role === "pharmacist" || profile.role === "staff");

  return NextResponse.json(
    {
      ok: true,
      serverTime,
      signedIn: true,
      storeId: profile.store_id,
      role: profile.role,
      canBill,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
