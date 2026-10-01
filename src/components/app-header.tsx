import { UserNav } from "@/components/user-nav";
import { HeaderTitle } from "@/components/header-title";
import { HeaderTrialBadge } from "@/components/header-trial-badge";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { getSubscriptionDisplay, type SubscriptionDisplay } from "@/lib/subscription-status";
import { getUnseenFeedbackReplyCount } from "@/lib/actions/feedback";

export async function AppHeader({ subtitle }: { subtitle?: string } = {}) {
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
    const supabase = await createClient();
    const [{ data: store }, feedbackCount] = await Promise.all([
      supabase
        .from("stores")
        .select("name, subscription_status, plan, trial_ends_at, paid_until, created_at")
        .eq("id", profile.store_id)
        .single(),
      getUnseenFeedbackReplyCount(),
    ]);
    if (store) {
      subscription = getSubscriptionDisplay(store);
      storeName = store.name;
    }
    unseenFeedbackCount = feedbackCount;
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 sm:px-5 sticky top-0 z-30">
      <h1 className="truncate font-heading text-lg font-bold sm:text-[19px]">
        {subtitle ?? <HeaderTitle />}
      </h1>
      <div className="ml-auto flex items-center gap-2.5 sm:gap-3 shrink-0">
        <span className="hidden text-xs text-muted-foreground sm:inline">{today}</span>
        {subscription && (
          <HeaderTrialBadge
            subscription={subscription}
            storeName={storeName}
            storeId={profile?.store_id}
          />
        )}
        {profile && <UserNav profile={profile} subscription={subscription} unseenFeedbackCount={unseenFeedbackCount} />}
      </div>
    </header>
  );
}
