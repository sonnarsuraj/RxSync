import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { AppHeader } from "@/components/app-header";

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

  return (
    <div className="app-canvas">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 px-4 py-4 sm:px-6">
        <AppHeader subtitle={t("title")} />
        <main className="flex-1 pb-6">{children}</main>
      </div>
    </div>
  );
}
