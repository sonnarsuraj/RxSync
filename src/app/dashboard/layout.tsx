import { redirect } from "next/navigation";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { getAccountAccessBlock, accessBlockRedirectPath } from "@/lib/auth/account-access";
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

  // Individual staff member profile deactivation check
  if (!profile.is_active && !isImpersonating) {
    redirect(accessBlockRedirectPath("suspended"));
  }

  const supabase = await createClient();
  // These two queries don't depend on each other — fire both at once instead
  // of paying two sequential round-trips on every single dashboard navigation.
  const [{ data: store }, { data: announcementsData }] = await Promise.all([
    supabase
      .from("stores")
      .select("name, is_active, subscription_status, trial_ends_at")
      .eq("id", profile.store_id)
      .single(),
    supabase
      .from("platform_announcements")
      .select("id, title, message, type")
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
  ]);

  if (!store && !isImpersonating) {
    redirect(accessBlockRedirectPath("suspended"));
  }

  // An impersonating platform admin needs to be able to look at any store
  // regardless of its own trial/subscription state (support access) — only
  // gate a real owner/staff member signed into their own store.
  if (store && !isImpersonating) {
    const blockReason = getAccountAccessBlock(store);
    if (blockReason) {
      redirect(accessBlockRedirectPath(blockReason));
    }
  }

  const announcements = announcementsData || [];

  return (
    <div className="flex min-h-screen bg-background pb-16 sm:pb-0">
      <div className="print:hidden z-50">
        <DashboardNav
          storeName={store?.name}
          userName={profile.full_name}
          roleLabel={profile.role.replace(/_/g, " ")}
          canRecordSupplierPayment={canEditInventory(profile.role)}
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
