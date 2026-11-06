import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getOpenFeedbackCount } from "@/lib/actions/feedback";
import { AppHeader } from "@/components/app-header";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminMobileNav, AdminSidebar } from "./admin-sidebar";

// Signed-in areas never belong in search results.
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  if (profile.role !== "platform_admin") {
    redirect("/dashboard");
  }

  const openFeedbackCount = await getOpenFeedbackCount();
  // Distinct unresolved errors (src/lib/error-log.ts); a failed count must never break the admin shell.
  const { count: openErrorCount } = await createAdminClient()
    .from("error_logs")
    .select("id", { count: "exact", head: true })
    .is("resolved_at", null)
    .then((res) => res, () => ({ count: 0 }));

  return (
    <div className="app-canvas flex">
      <AdminSidebar openFeedbackCount={openFeedbackCount} openErrorCount={openErrorCount ?? 0} />
      <div className="flex-1 flex min-h-dvh flex-col min-w-0 px-4 py-4 sm:px-6">
        <AppHeader menuBelow="md" />
        <AdminMobileNav openFeedbackCount={openFeedbackCount} openErrorCount={openErrorCount ?? 0} />
        <main className="flex-1 pb-6 mt-4">{children}</main>
      </div>
    </div>
  );
}
