import { UserNav } from "@/components/user-nav";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import { AssistantTrigger } from "@/components/assistant-trigger";
import { MobileMenuButton } from "@/components/mobile-menu-button";
import { GlobalSearch } from "@/components/global-search";
import { GlobalSearchButton } from "@/components/global-search-button";
import { HeaderTitle } from "@/components/header-title";
import { HeaderTrialBadge } from "@/components/header-trial-badge";
import { HeaderAlerts, HeaderStatus } from "@/components/header-live";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay, type SubscriptionDisplay } from "@/lib/subscription-status";
import { getUnseenFeedbackReplyCount } from "@/lib/actions/feedback";

// `assistant`: show the small "open assistant" button on touch devices. Only pass it where the
// chat widget is mounted (the dashboard); the admin console has no assistant.
export async function AppHeader({ subtitle, assistant = false, menuBelow = "sm" }: { subtitle?: string; assistant?: boolean; menuBelow?: "sm" | "md" } = {}) {
  const profile = await getCurrentProfile();

  let subscription: SubscriptionDisplay | null = null;
  let storeName = "Pharmacy Store";
  let unseenFeedbackCount = 0;
  if (profile?.store_id) {
    // Store comes from the per-request cache the layout already filled.
    const [store, feedbackCount] = await Promise.all([getCurrentStore(), getUnseenFeedbackReplyCount()]);
    if (store) {
      subscription = getSubscriptionDisplay(store);
      storeName = store.name;
    }
    unseenFeedbackCount = feedbackCount;
  }

  return (
    <header data-app-header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-5 sticky top-0 z-30">
      <h1 className="min-w-0 truncate font-heading text-lg font-bold sm:text-[1.1875rem]">
        {subtitle ?? <HeaderTitle />}
      </h1>
      {/* Store and live status, as in the new header design; the title stays so every page still says where you are. */}
      <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
        {profile?.store_id ? (<>
        <span className="max-w-[14rem] truncate rounded-lg border border-border bg-card px-2.5 py-1 text-[0.8125rem] font-semibold">{storeName}</span>
        <HeaderStatus />
        </>) : null}
      </div>
      <div className="flex-1 lg:hidden" />
      <div className="ml-auto flex items-center gap-2.5 sm:gap-3 shrink-0">
        {profile?.store_id ? (
          <>
            <GlobalSearch />
            <GlobalSearchButton />
            <HeaderAlerts className="max-sm:hidden" />
            <SupportWhatsAppLink variant="icon" storeName={storeName} className="max-lg:hidden" />
          </>
        ) : null}
        {subscription && (
          <HeaderTrialBadge
            subscription={subscription}
            storeName={storeName}
            storeId={profile?.store_id}
            canPay={profile?.role === "owner"}
          />
        )}
        {/* On a phone the assistant lives inside the menu; tablets keep the shortcut here. */}
        {assistant ? <span className="inline-flex max-sm:hidden"><AssistantTrigger /></span> : null}
        {profile && <UserNav profile={profile} subscription={subscription} unseenFeedbackCount={unseenFeedbackCount} />}
        <MobileMenuButton below={menuBelow} />
      </div>
    </header>
  );
}
