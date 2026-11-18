/**
 * Decides which failed database calls are BUGS worth recording in the error log, and describes
 * them. Pure (no imports) so scripts/test-db-error-watch.cjs can test it.
 *
 * Why this exists: server actions catch database errors and turn them into a friendly message
 * ("saleFailed"), so nothing ever crashes and nothing reached /admin/errors. The Supabase
 * clients now send every PostgREST response through `watchedFetch`, which uses this file to log
 * only the unexpected failures.
 *
 * EXPECTED (not logged): a business rule refusing something (our RPCs `raise exception` ->
 * P0001, or errcode 42501 for "not authorised"), duplicates (23505), a row still in use (23503),
 * a check constraint the user tripped (23514), "no row" from .single() (PGRST116), a page past
 * the end (PGRST103) and expired/invalid sessions (401, PGRST301-303).
 * UNEXPECTED (logged): everything else — missing column/function/table (42703, 42883, 42P01,
 * PGRST2xx), bad input reaching SQL (22xxx), not-null violations (23502), timeouts (57014),
 * deadlocks (40P01), server errors (5xx) and the database being unreachable.
 */

export type DbErrorBody = {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
};

export const EXPECTED_DB_ERROR_CODES: ReadonlySet<string> = new Set([
  "P0001", // raise exception in our RPCs = a business rule said no
  "42501", // RLS / "not authorised" (also raised on purpose by our RPCs)
  "23505", // unique violation (duplicate name / number)
  "23503", // foreign key: row still in use, or parent gone
  "23514", // check constraint
  "PGRST116", // .single() found 0 or 2+ rows
  "PGRST103", // requested range past the end
  "PGRST301", // JWT invalid / expired
  "PGRST302", // anonymous access disabled
  "PGRST303", // JWT claims invalid
]);

/** Only PostgREST traffic (tables + RPCs). Auth and storage errors are mostly user mistakes. */
export function restTarget(url: string): string | null {
  const marker = "/rest/v1/";
  const at = url.indexOf(marker);
  if (at === -1) return null;
  const rest = url.slice(at + marker.length);
  const target = rest.split("?")[0].replace(/\/+$/, "");
  return target || null;
}

export function shouldLogDbError(status: number, body: DbErrorBody | null, target: string | null): boolean {
  if (!target) return false;
  // The logger writes to error_logs itself; never log a failure of that write (loop).
  if (target === "error_logs") return false;
  if (status === 0) return true; // network failure: database unreachable
  if (status < 400) return false;
  if (status === 401) return false;
  const code = body?.code ?? null;
  if (code && EXPECTED_DB_ERROR_CODES.has(code)) return false;
  return true;
}

/** Fingerprint-friendly: the path names the operation, never the row ids or the filter values. */
export function describeDbError(input: {
  method: string;
  target: string;
  status: number;
  body: DbErrorBody | null;
  query?: string | null;
  page?: string | null;
}): { message: string; path: string; context: string } {
  const code = input.body?.code ?? (input.status === 0 ? "NETWORK" : `HTTP${input.status}`);
  const text = (input.body?.message ?? "").trim() || (input.status === 0 ? "Database unreachable" : "Database request failed");
  const kind = input.target.startsWith("rpc/") ? input.target : `table ${input.target}`;
  const lines = [
    `status: ${input.status}`,
    input.body?.details ? `details: ${input.body.details}` : null,
    input.body?.hint ? `hint: ${input.body.hint}` : null,
    input.page ? `page: ${input.page}` : null,
    input.query ? `query: ${input.query.slice(0, 300)}` : null,
  ].filter(Boolean);
  return {
    message: `[${code}] ${text} (${kind})`.slice(0, 500),
    path: `db ${input.method.toUpperCase()} ${input.target}`.slice(0, 300),
    context: lines.join("\n"),
  };
}

/** Reads `sub` from a Supabase access token without verifying it (for logging only). */
export function userIdFromBearer(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const token = authorization.replace(/^Bearer\s+/i, "");
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const json = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const sub = typeof json?.sub === "string" ? json.sub : null;
    return sub && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch {
    return null;
  }
}
