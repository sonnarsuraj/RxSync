import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";

// A bill the server refused (bad data / not allowed) is reported by the Windows app, so the
// owner sees it on the dashboard. The customer already has this bill; the owner decides what
// to do (usually make it again on the website). Same bill twice = one row.
const Schema = z.object({
  deviceId: z.string().uuid().nullable(),
  clientRequestId: z.string().uuid(),
  invoiceNo: z.string().trim().min(1).max(64),
  soldAt: z.string().datetime(),
  payable: z.number().min(0).max(1e11),
  reason: z.string().trim().min(1).max(500),
  payload: z.record(z.string(), z.unknown()),
});

export async function POST(request: Request) {
  const profile = await getCurrentProfile(true);
  if (!profile || !profile.is_active || !profile.store_id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalidBody" }, { status: 400 });
  }
  const parsed = Schema.safeParse(body);
  if (!parsed.success || JSON.stringify(parsed.data.payload).length > 200_000) {
    return NextResponse.json({ error: "invalidBody" }, { status: 400 });
  }
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("desktop_refused_bills").upsert(
    {
      store_id: profile.store_id,
      device_id: d.deviceId,
      client_request_id: d.clientRequestId,
      invoice_no: d.invoiceNo,
      sold_at: d.soldAt,
      payable: d.payable,
      reason: d.reason,
      payload: d.payload,
    },
    { onConflict: "store_id,client_request_id", ignoreDuplicates: true },
  );
  if (error) {
    return NextResponse.json({ error: "saveFailed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
