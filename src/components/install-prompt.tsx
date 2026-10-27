"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The browser's install event (Chrome / Edge / Samsung Internet on Android). Not in the standard DOM typings yet. */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const VISIT_DAYS_KEY = "rxsync_visit_days";
const DISMISSED_UNTIL_KEY = "rxsync_install_dismissed_until";
const DISMISS_DAYS = 14;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the banner simply behaves as if it were the first visit each time */
  }
};

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isTouchPhoneOrTablet = () => window.matchMedia("(pointer: coarse)").matches;
const isIosSafari = () => {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return ios && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
};

/** Remembers which calendar days the owner opened the app (local days, last few kept) and says if this is a return visit. */
function recordVisitAndIsReturning(): boolean {
  const today = new Date().toLocaleDateString("en-CA");
  let days: string[] = [];
  try {
    days = JSON.parse(read(VISIT_DAYS_KEY) ?? "[]");
    if (!Array.isArray(days)) days = [];
  } catch {
    days = [];
  }
  if (!days.includes(today)) {
    days = [...days, today].slice(-5);
    write(VISIT_DAYS_KEY, JSON.stringify(days));
  }
  return days.length >= 2;
}

/**
 * "Put RxSync on your phone": a small banner at the top of the page (inline, so it can never sit on top of the tab bar,
 * the chat bubble or the scroll-to-top button). Shown only to someone on a touch device who has come back on a second
 * day, who has not installed the app and has not said "not now" in the last two weeks. Android browsers get a real
 * Install button; Safari on iPhone cannot install from a button, so it gets the two-tap instruction instead.
 */
export function InstallPrompt() {
  const t = useTranslations("Common");
  const [mode, setMode] = useState<"hidden" | "native" | "ios">("hidden");
  const deferred = useRef<InstallEvent | null>(null);
  const eligible = useRef(false);

  useEffect(() => {
    if (isStandalone() || !isTouchPhoneOrTablet()) return;
    const until = Number(read(DISMISSED_UNTIL_KEY) ?? 0);
    if (until > Date.now()) return;
    eligible.current = recordVisitAndIsReturning();

    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it for our own button instead of the browser's mini-bar
      deferred.current = e as InstallEvent;
      if (eligible.current) setMode("native");
    };
    const onInstalled = () => {
      deferred.current = null;
      setMode("hidden");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (eligible.current && isIosSafari()) {
      // One-time decision after mount: these browser APIs do not exist while the server renders.
      setMode("ios");
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  const dismiss = () => {
    write(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISS_DAYS * 86_400_000));
    setMode("hidden");
  };
  const install = async () => {
    const event = deferred.current;
    if (!event) return;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      /* the browser refused or the person closed it: nothing to do */
    }
    deferred.current = null;
    setMode("hidden");
  };

  return (
    <section data-install-banner aria-label={t("installTitle")} className="mb-4 flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3 print:hidden lg:hidden">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Smartphone className="size-[1.15rem]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t("installTitle")}</p>
        <p className="text-xs text-muted-foreground">{mode === "ios" ? t("installIosHint") : t("installBody")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {mode === "native" ? (
            <Button type="button" size="sm" onClick={install}>
              {t("installButton")}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
            {t("installLater")}
          </Button>
        </div>
      </div>
      <button type="button" onClick={dismiss} aria-label={t("installLater")} className="-mr-1 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted">
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
