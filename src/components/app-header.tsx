import { Suspense } from "react";
import { UserNav } from "@/components/user-nav";
import { LanguageSwitcher } from "@/components/language-switcher";
import { AssistantTrigger } from "@/components/assistant-trigger";
import { MobileMenuButton } from "@/components/mobile-menu-button";
import { GlobalSearch } from "@/components/global-search";
import { GlobalSearchButton } from "@/components/global-search-button";
import { HeaderTitle } from "@/components/header-title";
import { HeaderTrialBadge } from "@/components/header-trial-badge";
import { HeaderAlerts } from "@/components/header-live";
import { HeaderStorePill } from "@/components/header-store-pill";
import { HeaderLiveTime } from "@/components/header-live-time";
import { HeaderHeldBills } from "@/components/header-held-bills";
import { HeaderNewBillButton } from "@/components/header-new-bill-button";
import { DesktopDownloadSlot } from "@/components/desktop-download-slot";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay, type SubscriptionDisplay } from "@/lib/subscription-status";
import { getUnseenFeedbackReplyCount } from "@/lib/actions/feedback";

// `assistant`: show the small "open assistant" button on touch devices. Only pass it where the
// chat widget is mounted (the dashboard); the admin console has no assistant.
export async function AppHeader({
  subtitle,
  assistant = false,
  menuBelow = "sm",
}: {
  subtitle?: string;
  assistant?: boolean;
  menuBelow?: "sm" | "md";
} = {}) {
  const profile = await getCurrentProfile();

  let subscription: SubscriptionDisplay | null = null;
  let storeName = "Pharmacy Store";
  let unseenFeedbackCount = 0;
  if (profile?.store_id) {
    // Store comes from the per-request cache the layout already filled.
    const [store, feedbackCount] = await Promise.all([
      getCurrentStore(),
      getUnseenFeedbackReplyCount(),
    ]);
    if (store) {
      subscription = getSubscriptionDisplay(store);
      storeName = store.name;
    }
    unseenFeedbackCount = feedbackCount;
  }

  return (
    <header
      data-app-header
      className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-5 sticky top-0 z-30 shadow-2xs"
    >
      {/* Left zone: Page Title & Interactive Store Pill with Quick Actions */}
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="min-w-0 truncate font-heading text-lg font-bold sm:text-[1.1875rem]">
          {subtitle ?? <HeaderTitle />}
        </h1>
        {profile?.store_id ? (
          <HeaderStorePill
            storeName={storeName}
            role={profile.role}
            storeId={profile.store_id}
            subscription={subscription}
          />
        ) : null}
      </div>

      {/* Right zone, left to right: the quiet clock (and an Offline chip only when the connection drops), then the
          tools. Support chat is deliberately NOT here: it already lives in the sidebar and the phone menu. */}
      <div className="ml-auto flex items-center gap-2 sm:gap-2.5 shrink-0">
        <HeaderLiveTime />

        {profile?.store_id ? (
          <>
            {/* Held bills: appears only while a bill is parked at the counter */}
            <HeaderHeldBills storeId={profile.store_id} />

            {/* Search (Ctrl+K): an icon until there is room for the wide field */}
            <GlobalSearch />
            <GlobalSearchButton />

            {/* Alerts bell (low stock, cheques, orders, promises). Phones get the same counts in the menu. */}
            {profile.role !== "staff" ? <HeaderAlerts className="max-sm:hidden" /> : null}

            {/* The main action, always one tap away (hidden while already on the billing page) */}
            <HeaderNewBillButton />
          </>
        ) : null}

        {/* Free-trial days left (only for stores on a trial) */}
        {subscription && (
          <HeaderTrialBadge
            subscription={subscription}
            storeName={storeName}
            storeId={profile?.store_id}
            canPay={profile?.role === "owner"}
          />
        )}

        {/* Assistant (touch / tablet) */}
        {assistant ? (
          <span className="inline-flex max-sm:hidden">
            <AssistantTrigger />
          </span>
        ) : null}

        {/* Language (English / हिंदी / मराठी): one tap from every screen, the same अ/A icon as the login page.
            Also still in the profile menu. */}
        <LanguageSwitcher compact />

        {/* Get the Windows desktop app (hidden inside desktop app and on phones) */}
        <Suspense fallback={null}>
          <DesktopDownloadSlot />
        </Suspense>

        {/* Profile menu */}
        {profile && (
          <UserNav
            profile={profile}
            subscription={subscription}
            unseenFeedbackCount={unseenFeedbackCount}
          />
        )}

        {/* Phone menu (hamburger) */}
        <MobileMenuButton below={menuBelow} />
      </div>
    </header>
  );
}
