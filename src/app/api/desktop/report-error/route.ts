import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logError } from "@/lib/error-log";

// Crashes inside the Windows app (main process or the offline counter) go to the same
// first-party error log as the website (/admin/errors), marked "[desktop <version>]".
// Signed-in users only; logError rate limits and collapses repeats.
const Schema = z.object({
  message: z.string().min(1).max(2000),
  stack: z.string().max(8000).optional(),
  where: z.enum(["main", "offline-counter"]),
  version: z.string().max(20),
});

export async function POST(request: Request) {
  const profile = await getCurrentProfile(true);
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalidBody" }, { status: 400 });
  }
  const parsed = Schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalidBody" }, { status: 400 });

  const { message, stack, where, version } = parsed.data;
  await logError({
    source: "client",
    message: `[desktop ${version}] ${message}`,
    stack: stack ?? null,
    path: `desktop:${where}`,
    storeId: profile.store_id ?? null,
    userId: profile.id,
    userAgent: request.headers.get("user-agent"),
  });
  return NextResponse.json({ ok: true });
}
