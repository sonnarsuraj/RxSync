import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Laptop, LogOut, ShieldAlert, Smartphone, Users } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { claimCurrentSession, type SessionStatus } from "@/lib/auth/device-session";
import { signOut } from "@/lib/actions/auth";
import { minutesSince } from "@/lib/device-info";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { SessionConflictActions } from "./session-conflict-actions";

/**
 * Where a signed-in browser lands when it can't hold a login slot: another device is
 * using the slot (offer to take it over), this session was ended elsewhere, or the store's
 * package doesn't include staff logins. Deliberately outside /dashboard so it can't loop.
 */
export default async function SessionConflictPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const t = await getTranslations("Session");
  const profile = await getCurrentProfile(true);
  if (!profile) redirect("/login");

  let view: "conflict" | "revoked" | "plan" = reason === "plan" ? "plan" : "revoked";
  let conflict: Extract<SessionStatus, { status: "conflict" }> | null = null;

  if (reason !== "revoked" && reason !== "plan") {
    // Re-evaluate: the other device may have signed out since we were redirected here.
    const status = await claimCurrentSession(false);
    if (status.status === "ok") redirect("/dashboard");
    if (status.status === "conflict") {
      view = "conflict";
      conflict = status;
    } else {
      view = status.status === "staff_not_allowed" ? "plan" : "revoked";
    }
  }

  if (view === "conflict" && conflict) {
    const isOwner = profile.role === "owner";
    const intro = !isOwner
      ? t("conflictMember")
      : conflict.deviceClass === "mobile"
        ? t("conflictMobile", { limit: conflict.limit })
        : t("conflictDesktop", { limit: conflict.limit });

    return (
      <Shell icon={<Users className="h-6 w-6" />} tone="warning">
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-lg font-bold">{t("conflictTitle")}</p>
          <p className="text-sm text-muted-foreground">{intro}</p>
        </div>

        <ul className="flex w-full flex-col gap-2 text-left">
          {conflict.sessions.map((s, i) => {
            const minutes = minutesSince(s.last_seen_at);
            const DeviceIcon = s.device_class === "mobile" ? Smartphone : Laptop;
            return (
              <li key={i} className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                <DeviceIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.label || t(s.device_class === "mobile" ? "deviceMobile" : "deviceDesktop")}</p>
                  <p className="text-xs text-muted-foreground">{t("lastActive", { minutes })}</p>
                </div>
              </li>
            );
          })}
        </ul>

        <SessionConflictActions
          endLabel={t("endAndContinue")}
          endingLabel={t("ending")}
          cancelLabel={t("cancelSignOut")}
          failedLabel={t("takeOverFailed")}
        />
        <p className="text-xs text-muted-foreground">{t("endHint")}</p>
      </Shell>
    );
  }

  return (
    <Shell icon={<ShieldAlert className="h-6 w-6" />} tone="destructive">
      <div className="flex flex-col gap-1.5">
        <p className="font-heading text-lg font-bold">{view === "plan" ? t("planTitle") : t("revokedTitle")}</p>
        <p className="text-sm text-muted-foreground">{view === "plan" ? t("planBody") : t("revokedBody")}</p>
      </div>
      <form action={signOut} className="w-full">
        <Button type="submit" className="w-full gap-2">
          <LogOut className="h-4 w-4" />
          {view === "plan" ? t("signOut") : t("signInAgain")}
        </Button>
      </form>
    </Shell>
  );
}

function Shell({
  icon,
  tone,
  children,
}: {
  icon: React.ReactNode;
  tone: "warning" | "destructive";
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-10 text-center">
      <BrandLogo size="md" priority />
      <div className="flex w-full max-w-[440px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 shadow-[0_2px_8px_rgba(15,23,42,0.05)]">
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-full ${
            tone === "warning" ? "bg-amber-100 dark:bg-amber-400/15 text-warning" : "bg-destructive/15 text-destructive"
          }`}
        >
          {icon}
        </div>
        {children}
      </div>
    </div>
  );
}
