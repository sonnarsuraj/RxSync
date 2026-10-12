import { getTranslations } from "next-intl/server";
import { Laptop, MonitorSmartphone, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { getAuthSessionId } from "@/lib/auth/device-session";
import { isoAgo, minutesSince } from "@/lib/device-info";
import { getPlanLimits } from "@/lib/plans";
import type { StoreSummary } from "@/lib/auth/get-profile";
import { SignOutDeviceButton } from "./sign-out-device-button";

// Matches the 5-minute "gone" rule in public.claim_session.
const LIVE_MS = 5 * 60 * 1000;

/**
 * Settings → Security: where this login is signed in right now, with a one-tap
 * "sign out" for any other device (useful when a counter PC was left logged in).
 */
export async function ActiveDevicesCard({
  role,
  store,
}: {
  role: string;
  store: StoreSummary | null;
}) {
  const t = await getTranslations("Session");
  const supabase = await createClient();
  const currentId = await getAuthSessionId();

  const { data } = await supabase
    .from("user_sessions")
    .select("id, device_class, device_label, last_seen_at")
    .is("revoked_at", null)
    .gte("last_seen_at", isoAgo(LIVE_MS))
    .order("last_seen_at", { ascending: false });

  const sessions = (data ?? []) as { id: string; device_class: "desktop" | "mobile"; device_label: string; last_seen_at: string }[];
  const limits = getPlanLimits(store);
  const hasOthers = sessions.some((s) => s.id !== currentId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MonitorSmartphone className="h-4 w-4 text-primary" />
          {t("devicesTitle")}
        </CardTitle>
        <CardDescription>
          {t("devicesDescription")}{" "}
          {role === "owner"
            ? t("devicesPlanOwner", { desktop: limits.ownerDesktop, mobile: limits.ownerMobile })
            : role === "platform_admin"
              ? null
              : t("devicesPlanMember")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {sessions.map((s) => {
          const isCurrent = s.id === currentId;
          const minutes = minutesSince(s.last_seen_at);
          const Icon = s.device_class === "mobile" ? Smartphone : Laptop;
          return (
            <div key={s.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {s.device_label || t(s.device_class === "mobile" ? "deviceMobile" : "deviceDesktop")}
                </p>
                <p className="text-xs text-muted-foreground">{t("lastActive", { minutes })}</p>
              </div>
              {isCurrent ? (
                <Badge variant="secondary">{t("thisDevice")}</Badge>
              ) : (
                <SignOutDeviceButton
                  sessionId={s.id}
                  label={t("signOutDevice")}
                  successLabel={t("deviceSignedOut")}
                  failedLabel={t("deviceSignOutFailed")}
                />
              )}
            </div>
          );
        })}
        {!hasOthers ? <p className="text-xs text-muted-foreground">{t("noOtherDevices")}</p> : null}
      </CardContent>
    </Card>
  );
}
