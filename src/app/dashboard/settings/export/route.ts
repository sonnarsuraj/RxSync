import type { NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { buildStoreExport, XLSX_MIME } from "@/lib/store-export";

// "Download my data": the store OWNER's own copy of everything in their store as one .xlsx. Owners
// only (not staff, not an impersonating admin), and only their own store — the store id comes from
// the signed-in profile, never from the URL. The export itself is heavy (every table), so it is
// limited to a few downloads per hour per store.
const MAX_PER_HOUR = 3;

export async function GET(_req: NextRequest) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "owner" || !profile.store_id) {
    return new Response("Forbidden", { status: 403 });
  }
  const storeId = profile.store_id;

  const admin = createAdminClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId)
    .eq("action", "store.data_exported")
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_PER_HOUR) {
    return new Response("You have downloaded your data several times in the last hour. Please try again later.", { status: 429 });
  }

  let result;
  try {
    result = await buildStoreExport(storeId, { forOwner: true });
  } catch (error) {
    console.error("owner export failed:", error);
    return new Response("Export failed. Please try again.", { status: 500 });
  }
  if (!result) return new Response("Store not found", { status: 404 });

  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "store.data_exported",
    targetId: String(storeId),
  });

  return new Response(result.buffer, {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
