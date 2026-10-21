import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { AlertTriangle, CreditCard, XCircle } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { PayOnline } from "@/components/pay-online";

const REASON_CONFIG = {
  suspended: { icon: AlertTriangle, titleKey: "accountSuspendedTitle", descriptionKey: "accountSuspendedDescription", subject: "Account suspended" },
  "past-due": { icon: CreditCard, titleKey: "accountPastDueTitle", descriptionKey: "accountPastDueDescription", subject: "Payment past due" },
  canceled: { icon: XCircle, titleKey: "accountCanceledTitle", descriptionKey: "accountCanceledDescription", subject: "Subscription canceled" },
} as const;

export default async function AccountSuspendedPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const t = await getTranslations("Auth");
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const config = REASON_CONFIG[reason as keyof typeof REASON_CONFIG] ?? REASON_CONFIG.suspended;
  const Icon = config.icon;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-10 text-center">
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 shadow-[0_2px_8px_rgba(15,23,42,0.05)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
          <Icon className="h-6 w-6" />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-lg font-bold">{t(config.titleKey)}</p>
          <p className="text-sm text-muted-foreground">{t(config.descriptionKey)}</p>
        </div>
        {config === REASON_CONFIG["past-due"] && profile.role === "owner" ? (
          <PayOnline storeName={profile.store?.name} phone={profile.phone} storeId={profile.store_id} />
        ) : null}
        <a
          href={`mailto:support.rxsync@gmail.com?subject=RxSync%20-%20${encodeURIComponent(config.subject)}`}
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
