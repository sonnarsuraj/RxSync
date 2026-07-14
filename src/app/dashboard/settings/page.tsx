import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Settings as SettingsIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { StoreForm } from "./store-form";
import { PreferencesForm } from "./preferences-form";

export default async function SettingsPage() {
  const t = await getTranslations("Settings");
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let store: {
    id: number;
    name: string;
    gstin: string | null;
    phone: string | null;
    address: string | null;
  } | null = null;

  if (profile.role === "owner" && profile.store_id) {
    const { data } = await supabase
      .from("stores")
      .select("id, name, gstin, phone, address")
      .eq("id", profile.store_id)
      .single();
    store = data;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/10 bg-primary/10 text-primary">
          <SettingsIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      <ProfileForm fullName={profile.full_name} phone={profile.phone} email={user?.email ?? ""} />
      <PasswordForm />
      {store ? <StoreForm store={store} /> : null}
      <PreferencesForm />
    </div>
  );
}
