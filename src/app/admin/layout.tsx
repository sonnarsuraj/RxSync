import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getOpenFeedbackCount } from "@/lib/actions/feedback";
import { AppHeader } from "@/components/app-header";
import { AdminSidebar } from "./admin-sidebar";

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

  const t = await getTranslations("Admin");
  const openFeedbackCount = await getOpenFeedbackCount();

  return (
    <div className="app-canvas flex">
      <AdminSidebar openFeedbackCount={openFeedbackCount} />
      <div className="flex-1 flex min-h-screen flex-col px-4 py-4 sm:px-6">
        <AppHeader subtitle={t("title")} />
        <main className="flex-1 pb-6 mt-4">{children}</main>
      </div>
    </div>
  );
}
