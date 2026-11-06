import { Suspense } from "react";
import { needsTermsAcceptance } from "@/lib/consent";
import { getTermsVersion } from "@/lib/auth/terms-status";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getCurrentProfile, canEditInventory, canViewPurchaseCost, getCurrentStore } from "@/lib/auth/get-profile";
import { getAccountAccessBlock, accessBlockRedirectPath } from "@/lib/auth/account-access";
import { ensureSession, getAuthSessionId } from "@/lib/auth/device-session";
import { SessionHeartbeat } from "@/components/session-heartbeat";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { getSubscriptionDisplay } from "@/lib/subscription-status";
import { AppHeader } from "@/components/app-header";
import { DashboardNav } from "@/components/dashboard-nav";
import { InstallPrompt } from "@/components/install-prompt";
import { TrialBottomBanner } from "@/components/trial-bottom-banner";
import { TextSizeProvider } from "@/components/text-size-provider";
import { parseTextSize, TEXT_SIZE_COOKIE } from "@/lib/text-size";
import { Skeleton } from "@/components/ui/skeleton";
import { ImpersonationBanner } from "./impersonation-banner";
import { AnnouncementBanner } from "./announcement-banner";
import { ChatWidget } from "@/components/chat-widget";
import { getChatHistory } from "@/lib/chat-history";
import type { ChatUIMessage } from "@/app/api/chat/route";
import type { Viewport } from "next";

// The phone status bar follows the new white header instead of the old green.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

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

import { getStartOfTodayIST } from "@/lib/date-utils";

// The empty-state greeting shows a quick snapshot instead of only "ask me anything" — same
// numbers the dashboard already shows this user, fetched here (Suspense-isolated, same
// reasoning as chat history above) rather than making the model call a tool just to answer
// the very first thing most owners open the widget to check.
async function ChatWidgetSection({
  profileId,
  storeId,
}: {
  profileId: string;
  storeId: number | null;
}) {
  const chatHistory = await getChatHistory(profileId, storeId);

  // The summary only ever renders on ChatWidget's zero-message empty state, and
  // initialMessages seeds useChat's state just once on mount — once a store has any
  // persisted conversation, this could never render again, so skip the two extra
  // queries entirely rather than paying for them on every dashboard navigation.
  if (chatHistory.length > 0) {
    return <ChatWidget initialMessages={chatHistory as ChatUIMessage[]} userId={profileId} storeId={storeId} />;
  }

  const supabase = await createClient();
  const startOfToday = getStartOfTodayIST();

  const [lowStockResult, todaySalesResult] = await Promise.all([
    supabase
      .from("v_low_stock")
      .select("medicine_id", { count: "exact", head: true })
      .eq("store_id", storeId ?? -1),
    supabase
      .from("sales")
      .select("total")
      .eq("store_id", storeId ?? -1)
      .eq("status", "completed")
      .gte("sale_date", startOfToday.toISOString()),
  ]);

  const todayRevenue = (todaySalesResult.data ?? []).reduce((sum, row) => sum + Number(row.total), 0);

  return (
    <ChatWidget
      initialMessages={chatHistory as ChatUIMessage[]}
      userId={profileId}
      storeId={storeId}
      summary={{
        lowStockCount: lowStockResult.count ?? 0,
        todaySalesCount: todaySalesResult.data?.length ?? 0,
        todayRevenue: formatCurrency(todayRevenue),
      }}
    />
  );
}

// Signed-in areas never belong in search results.
export const metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Session check runs in parallel with the profile lookup so it adds no latency to
  // navigation: one primary-key read in the normal case (see ensureSession).
  const [profile, sessionCheck, authSessionId] = await Promise.all([
    getCurrentProfile(),
    ensureSession(),
    getAuthSessionId(),
  ]);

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

  // Already loaded with the profile (one query) — see getCurrentStore.
  const store = await getCurrentStore();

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

  // Device limits: this browser's session must hold a slot (1 computer + 1 phone on the
  // 6-month package, 2 + 1 otherwise; one device for every staff login). A signed-in
  // device that doesn't gets the "end the other session?" screen instead of the app.
  if (!isAdmin) {
    if (sessionCheck.status === "conflict") redirect("/session-conflict");
    if (sessionCheck.status === "revoked") redirect("/session-conflict?reason=revoked");
    if (sessionCheck.status === "staff_not_allowed") redirect("/session-conflict?reason=plan");
  }

  // Staff logins, stores set up by the platform admin, and everyone when the policy version changes: accept first.
  if (!isAdmin && needsTermsAcceptance({ role: profile.role, terms_accepted_version: await getTermsVersion(profile.id) })) {
    redirect("/accept-terms");
  }

  const subscription = store ? getSubscriptionDisplay(store) : null;
  const cookieStore = await cookies();
  const impersonationExpiresAt = isImpersonating
    ? cookieStore.get("impersonated_store_expires_at")?.value ?? null
    : null;
  const textSize = parseTextSize(cookieStore.get(TEXT_SIZE_COOKIE)?.value);

  return (
    <TextSizeProvider initial={textSize}>
    {!isAdmin ? <SessionHeartbeat sessionId={authSessionId} /> : null}
    <div data-dash-shell className="flex min-h-dvh bg-background pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0">
      <div className="print:hidden z-50">
        <DashboardNav
          storeName={store?.name}
          userName={profile.full_name}
          roleLabel={profile.role.replace(/_/g, " ")}
          canRecordSupplierPayment={canEditInventory(profile.role)}
          canViewCost={canViewPurchaseCost(profile.role)}
        />
      </div>
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden print:overflow-visible">
        <div className="print:hidden flex flex-col">
          {isImpersonating && <ImpersonationBanner expiresAt={impersonationExpiresAt} />}
          <Suspense fallback={null}>
            <AnnouncementsSection />
          </Suspense>
          <AppHeader assistant />
        </div>
        <main className="flex-1 overflow-y-auto bg-background p-4 pb-28 sm:p-5 sm:pb-28 lg:p-6 lg:pb-28 print:p-0 print:overflow-visible">
          <div className="mx-auto max-w-[1140px] min-[1700px]:max-w-[1400px] print:max-w-none">
            <InstallPrompt />
            {children}
          </div>
        </main>
        <div className="print:hidden">
          <Suspense
            fallback={
              // Same fixed position/size as the real launcher button in chat-widget.tsx —
              // a null fallback left a bare gap where the button pops in once its data
              // resolves; this keeps the same footprint the whole time.
              <div className="fixed right-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] max-md:hidden [@media(pointer:coarse)]:hidden">
                <Skeleton className="size-13 rounded-full" />
              </div>
            }
          >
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
    </TextSizeProvider>
  );
}
