import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { getAccountAccessBlock, accessBlockRedirectPath } from "@/lib/auth/account-access";
import { createClient } from "@/lib/supabase/server";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { AppHeader } from "@/components/app-header";
import { DashboardNav } from "@/components/dashboard-nav";
import { TrialBottomBanner } from "@/components/trial-bottom-banner";
import { ImpersonationBanner } from "./impersonation-banner";
import { AnnouncementBanner } from "./announcement-banner";
import { ChatWidget } from "@/components/chat-widget";
import { getChatHistory } from "@/lib/chat-history";
import type { ChatUIMessage } from "@/app/api/chat/route";

// This layout re-runs on every client-side navigation inside /dashboard (it
// reads cookies()/auth on each request, so Next can't cache it) — anything
// awaited directly in the layout body blocks EVERY nav click app-wide until
// it resolves. Announcements and chat history don't gate anything (unlike
// the store lookup below, which the billing/suspension redirect depends
// on), so they're fetched in their own Suspense-wrapped components instead
// of the top-level Promise.all, cutting two of three blocking DB round
// trips off of every single navigation.
async function AnnouncementsSection() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("platform_announcements")
    .select("id, title, message, type")
    .eq("is_active", true)
    .order("created_at", { ascending: false });
  return <AnnouncementBanner announcements={data || []} />;
}

async function ChatWidgetSection({ profileId, storeId }: { profileId: string; storeId: number | null }) {
  const chatHistory = await getChatHistory(profileId, storeId);
  return <ChatWidget initialMessages={chatHistory as ChatUIMessage[]} />;
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  if (!profile) {
    // No profile row can mean either "never signed in" or "signed in via
    // Google but hasn't finished onboarding yet" (a fresh OAuth identity
    // has no profiles row until /onboarding creates one) — those need
    // different destinations, or a Google user who bookmarks/refreshes
    // /dashboard mid-onboarding would bounce to /login, which immediately
    // redirects an authenticated visitor back to /, landing them nowhere.
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    redirect(user ? "/onboarding" : "/login");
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
  const { data: store } = await supabase
    .from("stores")
    .select("name, is_active, subscription_status, plan, trial_ends_at, created_at")
    .eq("id", profile.store_id)
    .single();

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

  const subscription = store ? getSubscriptionDisplay(store) : null;
  const impersonationExpiresAt = isImpersonating
    ? (await cookies()).get("impersonated_store_expires_at")?.value ?? null
    : null;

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
          {isImpersonating && <ImpersonationBanner expiresAt={impersonationExpiresAt} />}
          <Suspense fallback={null}>
            <AnnouncementsSection />
          </Suspense>
          <AppHeader />
        </div>
        <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-5 lg:p-6 print:p-0 print:overflow-visible">
          <div className="mx-auto max-w-[1140px] print:max-w-none">
            {children}
          </div>
        </main>
        <div className="print:hidden">
          <Suspense fallback={null}>
            <ChatWidgetSection profileId={profile.id} storeId={profile.store_id} />
          </Suspense>
        </div>
        {subscription && store && (
          <TrialBottomBanner
            subscription={subscription}
            storeName={store.name}
            storeId={profile.store_id}
          />
        )}
      </div>
    </div>
  );
}
