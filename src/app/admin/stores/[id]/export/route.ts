import type { NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { buildStoreExport, XLSX_MIME } from "@/lib/store-export";

// Full data export of one store as a single .xlsx (one sheet per table) — the owner's copy of their
// data before closure, or on request (data-portability right under India's DPDP Act). Platform admin
// only; the builder (src/lib/store-export.ts) reads with the service-role client, so this check is the gate.
export async function GET(_req: NextRequest, ctx: RouteContext<"/admin/stores/[id]/export">) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const { id } = await ctx.params;
  const storeId = Number(id);
  if (!Number.isInteger(storeId)) return new Response("Bad store id", { status: 400 });

  let result;
  try {
    result = await buildStoreExport(storeId);
  } catch (error) {
    return new Response(`Export failed: ${(error as Error).message}`, { status: 500 });
  }
  if (!result) return new Response("Store not found", { status: 404 });

  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "admin.store_data_exported",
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
