"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle, Info, X, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";

export type Announcement = {
  id: number;
  title: string;
  message: string;
  type: "info" | "warning" | "success" | "destructive";
};

const STORAGE_KEY = "rxsync_dismissed_announcements";

const styles: Record<Announcement["type"], { bar: string; icon: React.ReactNode }> = {
  info: {
    bar: "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-100",
    icon: <Info className="size-5 text-blue-600 dark:text-blue-300" />,
  },
  warning: {
    bar: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100",
    icon: <AlertCircle className="size-5 text-amber-600 dark:text-amber-300" />,
  },
  success: {
    bar: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-100",
    icon: <CheckCircle className="size-5 text-emerald-600 dark:text-emerald-300" />,
  },
  destructive: {
    bar: "border-red-200 bg-red-50 text-red-900 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-100",
    icon: <XCircle className="size-5 text-red-600 dark:text-red-300" />,
  },
};

function readDismissed(): number[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
}

/**
 * Platform announcements shown above the app bar. A dismissed announcement stays dismissed on this device (remembered
 * per announcement id), so owners aren't shown the same notice again on every page load.
 */
export function AnnouncementBanner({ announcements }: { announcements: Announcement[] }) {
  const t = useTranslations("Common");
  const [dismissed, setDismissed] = useState<number[]>([]);

  useEffect(() => {
    // Read after mount: localStorage doesn't exist while the server renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(readDismissed());
  }, []);

  const active = announcements.filter((a) => !dismissed.includes(a.id));
  if (active.length === 0) return null;

  function dismiss(id: number) {
    const next = [...readDismissed(), id];
    setDismissed(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // remembering the dismissal is a convenience only
    }
  }

  return (
    <div className="flex w-full flex-col" role="region" aria-label={t("announcements")}>
      {active.map((a) => {
        const style = styles[a.type] ?? styles.info;
        return (
          <div key={a.id} role="status" className={`flex items-start justify-between gap-3 border-b px-4 py-2.5 sm:items-center sm:px-6 ${style.bar}`}>
            <div className="flex min-w-0 items-start gap-3 sm:items-center">
              <span className="mt-0.5 shrink-0 sm:mt-0">{style.icon}</span>
              <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
                <span className="text-sm font-semibold">{a.title}</span>
                <span aria-hidden className="hidden opacity-40 sm:inline">
                  •
                </span>
                <span className="text-sm opacity-90">{a.message}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismiss(a.id)}
              aria-label={t("dismiss")}
              title={t("dismiss")}
              className="-my-1 -mr-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
