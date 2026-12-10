import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getAccountAccessBlock } from "@/lib/auth/account-access";

const BodySchema = z.object({
  deviceId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  const profile = await getCurrentProfile(true);
  if (!profile || !profile.is_active || !profile.store_id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const store = await getCurrentStore();
  if (!store || getAccountAccessBlock(store) !== null) {
    return NextResponse.json({ error: "storeInactive" }, { status: 403 });
  }

  if (profile.role !== "owner" && profile.role !== "pharmacist" && profile.role !== "staff") {
    return NextResponse.json({ error: "notAllowed" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalidBody" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalidBody" }, { status: 400 });
  }

  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  if (parsed.data.deviceId) {
    const { data: existing } = await supabase
      .from("desktop_devices")
      .update({ last_seen_at: nowIso, name: parsed.data.name })
      .eq("id", parsed.data.deviceId)
      .eq("store_id", profile.store_id)
      .select("id, device_no")
      .maybeSingle<{ id: string; device_no: number }>();

    if (existing) {
      return NextResponse.json({ deviceId: existing.id, deviceNo: existing.device_no });
    }
  }

  const { data: maxRow } = await supabase
    .from("desktop_devices")
    .select("device_no")
    .eq("store_id", profile.store_id)
    .order("device_no", { ascending: false })
    .limit(1)
    .maybeSingle<{ device_no: number }>();

  const nextNo = (maxRow?.device_no ?? 0) + 1;

  const { data: inserted, error: insertErr } = await supabase
    .from("desktop_devices")
    .insert({
      store_id: profile.store_id,
      device_no: nextNo,
      name: parsed.data.name,
      last_seen_at: nowIso,
    })
    .select("id, device_no")
    .single<{ id: string; device_no: number }>();

  if (insertErr || !inserted) {
    return NextResponse.json({ error: "registerFailed" }, { status: 500 });
  }

  return NextResponse.json({ deviceId: inserted.id, deviceNo: inserted.device_no });
}
