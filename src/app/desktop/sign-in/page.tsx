import { DesktopSignInClient } from "./desktop-sign-in-client";

export default async function DesktopSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state } = await searchParams;
  return <DesktopSignInClient state={typeof state === "string" ? state : ""} />;
}
