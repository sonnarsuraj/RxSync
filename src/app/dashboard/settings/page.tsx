import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { StoreForm } from "./store-form";
import { PreferencesForm } from "./preferences-form";
import { SubscriptionCard } from "./subscription-card";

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
    invoice_title: string | null;
    invoice_footer_text: string | null;
    invoice_notes: string | null;
    signature_url: string | null;
    bank_details: string | null;
  } | null = null;

  if (profile.role === "owner" && profile.store_id) {
    const { data } = await supabase
      .from("stores")
      .select("id, name, gstin, phone, address, invoice_title, invoice_footer_text, invoice_notes, signature_url, bank_details")
      .eq("id", profile.store_id)
      .single();
    store = data;
  }

  let subscription: ReturnType<typeof getSubscriptionDisplay> | null = null;
  if (profile.store_id) {
    const { data } = await supabase
      .from("stores")
      .select("subscription_status, plan, trial_ends_at, created_at")
      .eq("id", profile.store_id)
      .single();
    if (data) subscription = getSubscriptionDisplay(data);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3.5">
      <h1 className="sr-only">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("subtitle")}</p>

      {subscription ? <SubscriptionCard subscription={subscription} /> : null}
      <ProfileForm fullName={profile.full_name} phone={profile.phone} email={user?.email ?? ""} />
      <PasswordForm />
      {store ? <StoreForm store={store} /> : null}
      <PreferencesForm />
    </div>
  );
}
