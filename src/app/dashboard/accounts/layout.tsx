import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { AccountsTabs } from "./accounts-tabs";

export default async function AccountsLayout({ children }: { children: ReactNode }) {
  // Store-wide takings, cheques and supplier dues are not for counter staff.
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "staff") redirect("/dashboard");
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4">
      <AccountsTabs />
      {children}
    </div>
  );
}
