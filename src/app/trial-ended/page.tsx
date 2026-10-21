import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Clock, MessageCircle } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { PayOnline } from "@/components/pay-online";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { BrandLogo } from "@/components/brand-logo";

export default async function TrialEndedPage() {
  const t = await getTranslations("Auth");
  const tCommon = await getTranslations("Common");
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  // "my pharmacy", not "your pharmacy" — this fills a WhatsApp message
  // written in the customer's own first-person voice ("my trial... has
  // ended"), so a second-person fallback would read as if addressed to the
  // wrong side of the conversation.
  let storeName = "my pharmacy";
  if (profile.store_id) {
    const supabase = await createClient();
    const { data: store } = await supabase.from("stores").select("name").eq("id", profile.store_id).single();
    if (store?.name) storeName = store.name;
  }

  const whatsappMessage = `Hi RxSync team, my trial for "${storeName}" has ended and I'd like to upgrade to the Pro plan.`;
  const whatsappUrl = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, whatsappMessage);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-10 text-center">
      <BrandLogo size="md" priority />
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 shadow-[0_2px_8px_rgba(15,23,42,0.05)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-400/15 text-warning">
          <Clock className="h-6 w-6" />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-lg font-bold">{t("trialEndedTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("trialEndedDescription")}</p>
        </div>
        {profile.role === "owner" ? <PayOnline storeName={storeName} phone={profile.phone} storeId={profile.store_id} /> : null}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-success py-2 text-sm font-medium text-success-foreground hover:bg-success/90"
        >
          <MessageCircle className="h-4 w-4" />
          {tCommon("whatsappUpgradeButton")}
        </a>
        <a
          href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Continue%20after%20trial"
          className="w-full"
        >
          <Button variant="outline" className="w-full">{t("contactUsButton")}</Button>
        </a>
        <form action={signOut} className="w-full">
          <Button type="submit" variant="outline" className="w-full">
            {t("signOutButton")}
          </Button>
        </form>
      </div>
    </div>
  );
}
