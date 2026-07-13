import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";
import { DashboardNav } from "@/components/dashboard-nav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  if (profile.role === "platform_admin" || !profile.store_id) {
    redirect("/admin");
  }

  const supabase = await createClient();
  const { data: store } = await supabase
    .from("stores")
    .select("name")
    .eq("id", profile.store_id)
    .single();

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader subtitle={store?.name} />
      <DashboardNav />
      <main className="flex-1 p-4 sm:p-6">{children}</main>
    </div>
  );
}
