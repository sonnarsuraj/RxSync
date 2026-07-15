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
    <div className="flex min-h-screen bg-background pb-16 sm:pb-0">
      <DashboardNav
        storeName={store?.name}
        userName={profile.full_name}
        roleLabel={profile.role.replace(/_/g, " ")}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        <AppHeader />
        <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-5 lg:p-6">
          <div className="mx-auto max-w-[1140px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
