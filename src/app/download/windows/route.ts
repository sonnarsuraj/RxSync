import { NextResponse } from "next/server";

const WINDOWS_INSTALLER_URL =
  "https://github.com/sonnarsuraj/RxSync/releases/latest/download/RxSyncSetup.exe";

export function GET(request: Request) {
  // Same switch as the header button: no installer published yet → back to the app, not a 404.
  if (process.env.NEXT_PUBLIC_DESKTOP_APP_LIVE !== "1") {
    return NextResponse.redirect(new URL("/dashboard", request.url), 302);
  }
  return NextResponse.redirect(WINDOWS_INSTALLER_URL, 302);
}
