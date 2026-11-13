import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export type AuditEventParams = {
  actorId?: string | null;
  storeId?: number | null;
  action: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
};

export async function logAuditEvent(params: AuditEventParams) {
  try {
    let clientIp = params.ipAddress;
    if (!clientIp) {
      const headerList = await headers();
      clientIp =
        headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        headerList.get("x-real-ip") ||
        "unknown";
    }

    const admin = createAdminClient();
    await admin.rpc("log_audit_event", {
      p_actor_id: params.actorId || null,
      p_store_id: params.storeId || null,
      p_action: params.action,
      p_target_id: params.targetId || null,
      p_details: params.details || {},
      p_ip_address: clientIp,
    });
  } catch (error) {
    // Audit logging failure should not crash primary application logic
    console.error("Failed to record audit log event:", error);
  }
}
