import { NextResponse } from "next/server";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getAccountAccessBlock } from "@/lib/auth/account-access";

export const dynamic = "force-dynamic";

export async function GET() {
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
