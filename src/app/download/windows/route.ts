import { NextResponse } from "next/server";
import { getDesktopInstaller } from "@/lib/desktop-release";

// Stable link for the Windows app: always the latest published installer.
// Nothing published yet → back to the home page instead of a "not found" page.
export async function GET(request: Request) {
  const installer = await getDesktopInstaller();
  if (!installer) {
    return NextResponse.redirect(new URL("/", request.url), 302);
  }
  return NextResponse.redirect(installer.url, 302);
}
