import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";

export default async function TrialEndedPage() {
  const t = await getTranslations("Auth");
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-10 text-center">
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 shadow-[0_2px_8px_rgba(51,41,28,0.05)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-warning/15 text-warning">
          <Clock className="h-6 w-6" />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-lg font-bold">{t("trialEndedTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("trialEndedDescription")}</p>
        </div>
        <a
          href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Continue%20after%20trial"
          className="w-full"
        >
          <Button className="w-full">{t("contactUsButton")}</Button>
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
