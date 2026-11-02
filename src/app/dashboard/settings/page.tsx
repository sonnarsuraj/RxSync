import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { getStoreTeamMembers } from "@/lib/actions/team";
import { PageIntro } from "@/components/page-intro";
import { SettingsTabs } from "./settings-tabs";
import { SubscriptionCard } from "./subscription-card";
import { ActiveDevicesCard } from "./active-devices-card";
import { DataExportCard } from "./data-export-card";
import { getPlanLimits } from "@/lib/plans";
import type { EmailReportSettings } from "./email-reports-form";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const t = await getTranslations("Settings");
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  // Local JWT check (getClaims) — getUser() was an extra network round trip
  // just to read the email that's already in the verified token.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = { email: (claimsData?.claims?.email as string | undefined) ?? "" };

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
    drug_license_no: string | null;
    logo_image: string | null;
    signature_image: string | null;
    invoice_watermark: string;
    upi_vpa: string | null;
    upi_payee_name: string | null;
    upi_qr_payload: string | null;
    upi_qr_signed: boolean;
    upi_qr_image: string | null;
    upi_qr_mode: string;
  } | null = null;

  if (profile.role === "owner" && profile.store_id) {
    const { data } = await supabase
      .from("stores")
      .select("id, name, gstin, phone, address, invoice_title, invoice_footer_text, invoice_notes, signature_url, bank_details, drug_license_no, logo_image, signature_image, invoice_watermark, upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image, upi_qr_mode")
      .eq("id", profile.store_id)
      .single();
    store = data;
  }

  let subscription: ReturnType<typeof getSubscriptionDisplay> | null = null;
  const currentStore = await getCurrentStore();
  if (currentStore) subscription = getSubscriptionDisplay(currentStore);

  const teamMembers = profile.store_id ? await getStoreTeamMembers({ withInsights: tab === "team" }) : [];
  const staffLoginsAllowed = getPlanLimits(currentStore).staffLogins;

  // Daily sales email settings (owner only). No row yet = defaults. The last
  // send comes from the admin-only log, read server-side for this store only.
  let emailReports: EmailReportSettings | null = null;
  if (store) {
    const [{ data: es }, { data: last }] = await Promise.all([
      supabase
        .from("store_email_settings")
        .select("daily_summary_enabled, extra_recipients, language, send_time, admin_paused")
        .eq("store_id", store.id)
        .maybeSingle<{ daily_summary_enabled: boolean; extra_recipients: string[]; language: string; send_time: string; admin_paused: boolean }>(),
      createAdminClient()
        .from("email_send_log")
        .select("created_at")
        .eq("store_id", store.id)
        .eq("kind", "daily_summary")
        .eq("trigger", "cron")
        .eq("ok", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ created_at: string }>(),
    ]);
    emailReports = {
      enabled: es?.daily_summary_enabled ?? true,
      extraRecipients: es?.extra_recipients ?? [],
      language: es?.language === "hi" || es?.language === "mr" ? es.language : "en",
      sendTime: (es?.send_time ?? "23:00").slice(0, 5),
      adminPaused: es?.admin_paused ?? false,
      lastSentAt: last?.created_at ?? null,
    };
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 xl:max-w-6xl">
      <PageIntro title={t("title")} description={t("subtitle")} />

      <SettingsTabs
        showActivityLog={profile.role === "owner" || profile.role === "platform_admin"}
        // Gentle "needs attention" dots in the nav: only for things that print on
        // bills or that customers pay through. Nothing here blocks the app.
        incomplete={{
          store: store ? !store.gstin || !store.drug_license_no || !store.address : false,
          payments: store ? !store.upi_vpa && !store.upi_qr_payload : false,
        }}
        profile={profile}
        userEmail={user?.email ?? ""}
        store={store}
        teamMembers={teamMembers}
        emailReports={emailReports}
        staffLoginsAllowed={staffLoginsAllowed}
        devicesNode={
          <>
            <ActiveDevicesCard role={profile.role} store={currentStore} />
            {profile.role === "owner" ? <DataExportCard /> : null}
          </>
        }
        subscriptionNode={subscription ? <SubscriptionCard subscription={subscription} storeName={store?.name} storeId={profile.store_id} canPay={profile.role === "owner"} /> : null}
      />
    </div>
  );
}
