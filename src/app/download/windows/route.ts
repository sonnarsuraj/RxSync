import { NextResponse } from "next/server";

const WINDOWS_INSTALLER_URL =
  "https://github.com/sonnarsuraj/RxSync/releases/latest/download/RxSyncSetup.exe";

export function GET() {
  return NextResponse.redirect(WINDOWS_INSTALLER_URL, 302);
}
