import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Signed, expiring link to a customer's "pay your dues" page (/pay/<token>).
// The token names only the store and customer; the page always shows the
// customer's live outstanding balance, so an old link never asks for a stale
// amount. HMAC-SHA256 with a server-only secret: it can't be forged or edited.

const TTL_DAYS = 30;

function secret() {
  const s = process.env.PAY_LINK_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("No secret configured for payment links");
  return s;
}

const sign = (body: string) => createHmac("sha256", secret()).update(`pay-link:${body}`).digest("base64url").slice(0, 32);

export function createPayToken(storeId: number, customerId: number, now = Date.now()) {
  const exp = Math.floor(now / 1000) + TTL_DAYS * 86_400;
  const body = Buffer.from(JSON.stringify({ s: storeId, c: customerId, e: exp })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readPayToken(token: string): { storeId: number; customerId: number } | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { s: number; c: number; e: number };
    if (!Number.isInteger(p.s) || !Number.isInteger(p.c) || p.e * 1000 < Date.now()) return null;
    return { storeId: p.s, customerId: p.c };
  } catch {
    return null;
  }
}
