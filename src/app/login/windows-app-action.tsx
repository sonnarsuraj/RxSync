"use client";

import { useSyncExternalStore } from "react";
import { CheckCircle2, MonitorDown } from "lucide-react";

const emptySubscribe = () => () => {};
const inDesktopApp = () =>
  Boolean((window as unknown as { rxDesktop?: { isDesktop?: boolean } }).rxDesktop?.isDesktop);

/** Download button for the Windows app; inside the app it says "you are using it now". */
export function WindowsAppAction({
  available,
  labels,
}: {
  available: boolean;
  labels: { download: string; meta: string; soon: string; inApp: string };
}) {
  const inApp = useSyncExternalStore(emptySubscribe, inDesktopApp, () => false);

  if (inApp) {
    return (
      <p className="flex items-center gap-1.5 text-xs font-medium text-success">
        <CheckCircle2 className="size-4" aria-hidden /> {labels.inApp}
      </p>
    );
  }
  if (!available) {
    return <p className="text-[11px] text-muted-foreground">{labels.soon}</p>;
  }
  return (
    <div className="space-y-1">
      <a
        href="/download/windows"
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <MonitorDown className="size-4" aria-hidden />
        {labels.download}
      </a>
      <p className="text-center text-[10px] text-muted-foreground">{labels.meta}</p>
    </div>
  );
}
