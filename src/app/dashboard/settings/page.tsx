import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { getStoreTeamMembers } from "@/lib/actions/team";
import { SettingsTabs } from "./settings-tabs";
import { SubscriptionCard } from "./subscription-card";

export default async function SettingsPage() {
  const t = await getTranslations("Settings");
  const tc = await getTranslations("Corrections");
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
      .select("subscription_status, plan, trial_ends_at, paid_until, created_at")
      .eq("id", profile.store_id)
      .single();
    if (data) subscription = getSubscriptionDisplay(data);
  }

  const teamMembers = profile.store_id ? await getStoreTeamMembers() : [];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-xs text-muted-foreground mt-0.5">{t("subtitle")}</p>
      </div>

      {profile.role === "owner" || profile.role === "platform_admin" ? (
        <Link
          href="/dashboard/activity"
          className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-sm transition-colors hover:bg-muted/50"
        >
          <span>
            <span className="font-semibold">{tc("activityLogTitle")}</span>
            <span className="block text-xs text-muted-foreground">{tc("activityLogSubtitle")}</span>
          </span>
          <span aria-hidden className="text-muted-foreground">→</span>
        </Link>
      ) : null}

      <SettingsTabs
        profile={profile}
        userEmail={user?.email ?? ""}
        store={store}
        teamMembers={teamMembers}
        subscriptionNode={subscription ? <SubscriptionCard subscription={subscription} storeName={store?.name} storeId={profile.store_id} /> : null}
      />
    </div>
  );
}
