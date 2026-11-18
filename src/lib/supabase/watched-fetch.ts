import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import {
  describeDbError,
  restTarget,
  shouldLogDbError,
  userIdFromBearer,
  type DbErrorBody,
} from "@/lib/db-error-watch";

/**
 * `fetch` for the server-side Supabase clients. Behaves exactly like fetch (same response, same
 * thrown errors); when a PostgREST call fails in an UNEXPECTED way (see db-error-watch.ts) it
 * records it in the error log after the response is sent, so a server action that turned the
 * failure into "saleFailed" still leaves a trace in /admin/errors.
 *
 * Cost on the happy path: one `res.ok` check. Nothing here can make a request fail.
 */
export const watchedFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const target = restTarget(url);
  if (!target) return fetch(input, init);

  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  let authorization: string | null = null;
  try {
    authorization = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get("authorization");
  } catch {
    // unusual header shape: log without a user
  }
  const query = url.includes("?") ? decodeSafe(url.slice(url.indexOf("?") + 1)) : null;

  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    if (!aborted && shouldLogDbError(0, null, target)) {
      schedule(async () => {
        const body: DbErrorBody = { message: err instanceof Error ? err.message : String(err) };
        await record({ method, target, status: 0, body, query, authorization });
      });
    }
    throw err;
  }

  if (!res.ok && res.status !== 401) {
    const copy = res.clone();
    schedule(async () => {
      let body: DbErrorBody | null = null;
      try {
        body = (await copy.json()) as DbErrorBody;
      } catch {
        body = null;
      }
      if (!shouldLogDbError(res.status, body, target)) return;
      await record({ method, target, status: res.status, body, query, authorization });
    });
  }
  return res;
};

/**
 * For an action's LAST-RESORT branch ("saveFailed" after none of its known messages matched).
 * watchedFetch already logs unexpected codes; this catches the one case it deliberately skips:
 * a business-rule exception (P0001) that the UI has no friendly message for — usually a new
 * rule in an RPC that nobody mapped, so the user only sees a generic failure.
 */
export function reportUnmappedRpcError(rpc: string, error: { code?: string | null; message?: string | null } | null) {
  if (!error || error.code !== "P0001") return;
  schedule(async () => {
    const { logError } = await import("@/lib/error-log");
    await logError({
      source: "server",
      message: `[P0001 unmapped] ${(error.message ?? "").slice(0, 400)} (rpc/${rpc})`,
      stack: "A database rule refused this and the app showed a generic error. Map the message to a friendly one in the action.",
      path: `action unmapped rpc/${rpc}`,
    });
  });
}

function decodeSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Same rule as instrumentation.ts: local dev uses the production database, so its mistakes must not fill the
// production error log. Set ERROR_LOG_IN_DEV=1 to try it locally.
const LOGGING_ON = process.env.NODE_ENV === "production" || process.env.ERROR_LOG_IN_DEV === "1";

/** after() when inside a request; otherwise (scripts, build) fire and forget. Never throws. */
function schedule(task: () => Promise<void>) {
  if (!LOGGING_ON) return;
  const safe = () => task().catch((err) => console.error("db error watch failed:", err));
  try {
    after(safe);
  } catch {
    void safe();
  }
}

async function record(input: {
  method: string;
  target: string;
  status: number;
  body: DbErrorBody | null;
  query: string | null;
  authorization: string | null;
}) {
  let page: string | null = null;
  let userAgent: string | null = null;
  try {
    // Readable inside after() for server actions and route handlers; throws in a Server
    // Component's after(), which is fine: we just log without the page.
    const h = await headers();
    const referer = h.get("referer");
    page = referer ? new URL(referer).pathname : null;
    userAgent = h.get("user-agent");
  } catch {
    // no request context
  }
  const { message, path, context } = describeDbError({ ...input, page });
  const userId = userIdFromBearer(input.authorization);
  let storeId: number | null = null;
  if (userId) {
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { data } = await createAdminClient()
        .from("profiles")
        .select("store_id")
        .eq("id", userId)
        .maybeSingle<{ store_id: number | null }>();
      storeId = data?.store_id ?? null;
    } catch {
      // log without the store
    }
  }
  const { logError } = await import("@/lib/error-log");
  await logError({ source: "server", message, stack: context, path, storeId, userId, userAgent });
}
