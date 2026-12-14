"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, LogIn, MonitorDown, Wifi } from "lucide-react";

const emptySubscribe = () => () => {};
const inDesktopApp = () =>
  Boolean((window as unknown as { rxDesktop?: { isDesktop?: boolean } }).rxDesktop?.isDesktop);

/**
 * Sign-in page inside the Windows app only: a short animated 3-step note that this
 * computer needs the internet once (sign in + copy medicines), then bills offline.
 * The three steps light up one after another.
 */
export function DesktopLoginNote() {
  const t = useTranslations("Desktop");
  const show = useSyncExternalStore(emptySubscribe, inDesktopApp, () => false);
  if (!show) return null;

  const steps = [
    { icon: Wifi, text: t("loginNoteStep1") },
    { icon: LogIn, text: t("loginNoteStep2") },
    { icon: MonitorDown, text: t("loginNoteStep3") },
  ];

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5">
      <p className="mb-3 text-sm font-semibold text-foreground">{t("loginNoteTitle")}</p>
      <ol className="space-y-2">
        {steps.map(({ icon: Icon, text }, i) => (
          <li
            key={text}
            className="flex items-center gap-3 rounded-xl border border-transparent bg-card/70 px-3 py-2 text-[13px] text-foreground motion-safe:animate-[rx-step_6s_ease-in-out_infinite]"
            style={{ animationDelay: `${i * 2}s` }}
          >
            <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4" aria-hidden />
              <span className="absolute -left-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {i + 1}
              </span>
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-start gap-2 text-xs font-medium text-success">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("loginNoteAfter")}
      </p>
      <style>{`@keyframes rx-step{0%,28%{border-color:color-mix(in oklab,var(--primary) 45%,transparent);background:var(--card);transform:translateX(3px)}34%,100%{border-color:transparent;transform:none}}`}</style>
    </div>
  );
}
