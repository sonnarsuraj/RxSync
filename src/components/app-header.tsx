import { UserNav } from "@/components/user-nav";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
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

      {/* Middle & Right zone: Smart Counter Shortcuts, Alerts, Clock & Tools */}
      <div className="ml-auto flex items-center gap-2 sm:gap-2.5 shrink-0">
        {profile?.store_id ? (
          <>
            {/* 1. Fast POS New Bill Action */}
            <HeaderNewBillButton />

            {/* 2. Dynamic Parked/Held Bills Counter */}
            <HeaderHeldBills storeId={profile.store_id} />

            {/* 3. Global Command Search (Ctrl+K) */}
            <GlobalSearch />
            <GlobalSearchButton />

            {/* 4. Smart Alerts Hub (Low stock, cheques, orders) */}
            <HeaderAlerts />

            {/* 5. Support WhatsApp */}
            <SupportWhatsAppLink
              variant="icon"
              storeName={storeName}
              className="max-lg:hidden"
            />
          </>
        ) : null}

        {/* 6. Dynamic Live IST Digital Clock & Cloud Sync Dot */}
        <HeaderLiveTime />

        {/* 7. Trial Badge (if applicable) */}
        {subscription && (
          <HeaderTrialBadge
            subscription={subscription}
            storeName={storeName}
            storeId={profile?.store_id}
            canPay={profile?.role === "owner"}
          />
        )}

        {/* 8. Assistant Trigger (Touch/Tablet) */}
        {assistant ? (
          <span className="inline-flex max-sm:hidden">
            <AssistantTrigger />
          </span>
        ) : null}

        {/* 9. User Profile & Navigation */}
        {profile && (
          <UserNav
            profile={profile}
            subscription={subscription}
            unseenFeedbackCount={unseenFeedbackCount}
          />
        )}

        {/* 10. Mobile Menu Button */}
        <MobileMenuButton below={menuBelow} />
      </div>
    </header>
  );
}
