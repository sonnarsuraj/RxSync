"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { MonitorDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DesktopSmartScreenHelp } from "@/components/desktop-smartscreen-help";

const PROMO_DISMISSED_KEY = "rx_desktop_promo_dismissed";

const emptySubscribe = () => () => {};

function getClientEnvSnapshot(): string {
  const rxDesktop = (window as unknown as { rxDesktop?: { isDesktop?: boolean } }).rxDesktop;
  const inDesktop = Boolean(rxDesktop?.isDesktop);
  const platform = (navigator.platform || navigator.userAgent || "").toLowerCase();
  const isWindows = platform.includes("win");
  let promoDismissed = false;
  try {
    promoDismissed = localStorage.getItem(PROMO_DISMISSED_KEY) === "1";
  } catch {
    promoDismissed = true;
  }
  return `${inDesktop ? "1" : "0"}|${isWindows ? "1" : "0"}|${promoDismissed ? "1" : "0"}`;
}

/**
 * Header "Windows app" button. Rendered by DesktopDownloadSlot only when a published
 * installer exists (lib/desktop-release.ts), so the download never leads nowhere.
 */
export function DesktopDownloadButton({ version, sizeMb }: { version: string; sizeMb: number }) {
  const t = useTranslations("Desktop");
  const envSnapshot = useSyncExternalStore(
    emptySubscribe,
    getClientEnvSnapshot,
    () => "0|1|1",
  );
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [dotDismissedNow, setDotDismissedNow] = useState(false);
  const [open, setOpen] = useState(false);

  const [inDesktopFlag, isWindowsFlag, promoDismissedFlag] = envSnapshot.split("|");
  const isDesktopApp = inDesktopFlag === "1";
  const isWindows = isWindowsFlag === "1";
  const showDot = promoDismissedFlag !== "1" && !dotDismissedNow;

  if (!mounted || isDesktopApp) return null;

  function dismissDot() {
    setDotDismissedNow(true);
    try {
      localStorage.setItem(PROMO_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  }

  function handleOpen() {
    dismissDot();
    setOpen(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleOpen}
        title={t("headerTooltip")}
        aria-label={t("headerTooltip")}
        className="relative hidden md:inline-flex h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
      >
        <MonitorDown className="h-4 w-4" />
        {showDot ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-card"
          />
        ) : null}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[95vw] sm:max-w-md max-h-[88dvh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
            <DialogDescription>{t("dialogDescription")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm text-muted-foreground">
            <p>{t("dialogBody")}</p>
            <p className="text-xs font-medium text-foreground/80">
              {t("versionLabel", { version })} · {sizeMb} MB
            </p>
            {isWindows ? (
              <DesktopSmartScreenHelp
                labels={{ title: t("ssTitle"), text: t("ssText"), moreInfo: t("ssMoreInfo"), runAnyway: t("ssRunAnyway") }}
              />
            ) : null}
            {!isWindows ? (
              <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-foreground">
                {t("windowsOnlyNote")}
              </p>
            ) : null}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("closeButton")}
            </Button>
            {isWindows ? (
              <Button
                render={<a href="/download/windows" />}
                onClick={() => setOpen(false)}
              >
                <MonitorDown className="mr-1.5 h-4 w-4" />
                {t("downloadButton")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
