import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";
import { DashboardNav } from "@/components/dashboard-nav";
import { ImpersonationBanner } from "./impersonation-banner";
import { AnnouncementBanner } from "./announcement-banner";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  const isAdmin = profile.role === "platform_admin";
  const isImpersonating = isAdmin && profile.store_id !== null;

  if ((isAdmin && !isImpersonating) || (!isAdmin && !profile.store_id)) {
    redirect("/admin");
  }

  const supabase = await createClient();
  const { data: store } = await supabase
    .from("stores")
    .select("name")
    .eq("id", profile.store_id)
    .single();

  const { data: announcementsData } = await supabase
    .from("platform_announcements")
    .select("id, title, message, type")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  const announcements = announcementsData || [];

  return (
    <div className="flex min-h-screen bg-background pb-16 sm:pb-0">
      <div className="print:hidden z-50">
        <DashboardNav
          storeName={store?.name}
          userName={profile.full_name}
          roleLabel={profile.role.replace(/_/g, " ")}
        />
      </div>
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="print:hidden flex flex-col">
          {isImpersonating && <ImpersonationBanner />}
          <AnnouncementBanner announcements={announcements} />
          <AppHeader />
        </div>
        <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-5 lg:p-6 print:p-0 print:overflow-visible">
          <div className="mx-auto max-w-[1140px] print:max-w-none">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
