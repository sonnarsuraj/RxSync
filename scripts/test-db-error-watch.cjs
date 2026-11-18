/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/db-error-watch.ts (which DB failures reach /admin/errors).   Run: node scripts/test-db-error-watch.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const w = load("src/lib/db-error-watch.ts");

const BASE = "https://abc.supabase.co";
eq("rpc target", w.restTarget(`${BASE}/rest/v1/rpc/create_sale`), "rpc/create_sale");
eq("table target drops the query", w.restTarget(`${BASE}/rest/v1/sales?select=id&store_id=eq.5`), "sales");
eq("auth is not watched", w.restTarget(`${BASE}/auth/v1/token?grant_type=password`), null);
eq("storage is not watched", w.restTarget(`${BASE}/storage/v1/object/invoices/a.pdf`), null);

const log = (status, code, target = "rpc/create_sale") => w.shouldLogDbError(status, code ? { code, message: "x" } : null, target);
// expected: business rules and user mistakes
eq("business rule (P0001) is not a bug", log(400, "P0001"), false);
eq("not authorised (42501) is not a bug", log(403, "42501"), false);
eq("duplicate (23505) is not a bug", log(409, "23505"), false);
eq("row in use (23503) is not a bug", log(409, "23503"), false);
eq("check constraint (23514) is not a bug", log(400, "23514"), false);
eq(".single() no row (PGRST116) is not a bug", log(406, "PGRST116"), false);
eq("expired session (401) is not a bug", log(401, "PGRST301"), false);
eq("401 without a body is not a bug", log(401, null), false);
// unexpected: real bugs / outages
eq("missing column (42703) is logged", log(400, "42703", "sales"), true);
eq("missing function (PGRST202) is logged", log(404, "PGRST202"), true);
eq("missing table (42P01) is logged", log(404, "42P01", "orders"), true);
eq("bad input reaching SQL (22P02) is logged", log(400, "22P02", "customers"), true);
eq("not-null violation (23502) is logged", log(400, "23502", "sales"), true);
eq("statement timeout (57014) is logged", log(500, "57014"), true);
eq("5xx without a body is logged", log(503, null), true);
eq("network failure is logged", log(0, null), true);
eq("success is never logged", log(200, null), false);
eq("no target (auth) is never logged", log(500, "XX000", null), false);
eq("failures writing error_logs are never logged (loop)", log(500, "XX000", "error_logs"), false);

const d = w.describeDbError({
  method: "post",
  target: "rpc/create_sale",
  status: 400,
  body: { code: "42883", message: "function round(text) does not exist", hint: "No function matches", details: null },
  query: null,
  page: "/dashboard/billing",
});
eq("message names code, text and rpc", d.message, "[42883] function round(text) does not exist (rpc/create_sale)");
eq("path is stable for fingerprinting", d.path, "db POST rpc/create_sale");
eq("context keeps status, hint and page", d.context, "status: 400\nhint: No function matches\npage: /dashboard/billing");
const t = w.describeDbError({ method: "GET", target: "sales", status: 0, body: null });
eq("network failure message", t.message, "[NETWORK] Database unreachable (table sales)");
const long = w.describeDbError({ method: "GET", target: "sales", status: 500, body: { message: "x".repeat(900) }, query: "q".repeat(900) });
eq("message is capped at 500", long.message.length, 500);
eq("query is capped at 300", long.context.split("query: ")[1].length, 300);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const uid = "0b6f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
eq("user id read from a JWT", w.userIdFromBearer(`Bearer ${b64({ alg: "HS256" })}.${b64({ sub: uid })}.sig`), uid);
eq("secret key is not a JWT", w.userIdFromBearer("Bearer sb_secret_abc"), null);
eq("non-uuid sub ignored", w.userIdFromBearer(`Bearer a.${b64({ sub: "service_role" })}.c`), null);
eq("garbage ignored", w.userIdFromBearer("Bearer a.%%%.c"), null);
eq("missing header", w.userIdFromBearer(null), null);

done();
