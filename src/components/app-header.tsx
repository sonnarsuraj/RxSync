import { UserNav } from "@/components/user-nav";
import { AssistantTrigger } from "@/components/assistant-trigger";
import { HeaderTitle } from "@/components/header-title";import { HeaderTrialBadge } from "@/components/header-trial-badge";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { getSubscriptionDisplay, type SubscriptionDisplay } from "@/lib/subscription-status";
import { getUnseenFeedbackReplyCount } from "@/lib/actions/feedback";

// `assistant`: show the small "open assistant" button on touch devices. Only pass it where the
// chat widget is mounted (the dashboard); the admin console has no assistant.
export async function AppHeader({ subtitle, assistant = false }: { subtitle?: string; assistant?: boolean } = {}) {
  const profile = await getCurrentProfile();
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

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
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 sm:px-5 sticky top-0 z-30">
      <h1 className="min-w-0 flex-1 truncate font-heading text-lg font-bold sm:text-[1.1875rem]">
        {subtitle ?? <HeaderTitle />}
      </h1>
      <div className="ml-auto flex items-center gap-2.5 sm:gap-3 shrink-0">
        <span className="hidden text-xs text-muted-foreground sm:inline">{today}</span>        {subscription && (
          <HeaderTrialBadge
            subscription={subscription}
            storeName={storeName}
            storeId={profile?.store_id}
            canPay={profile?.role === "owner"}
          />
        )}
        {assistant ? <AssistantTrigger /> : null}
        {profile && <UserNav profile={profile} subscription={subscription} unseenFeedbackCount={unseenFeedbackCount} />}
      </div>
    </header>
  );
}
