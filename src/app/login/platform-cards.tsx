import { getTranslations } from "next-intl/server";
import { ArrowRight, Check, Globe, MonitorDown, WifiOff } from "lucide-react";
import { getDesktopInstaller } from "@/lib/desktop-release";
import { WindowsAppAction } from "./windows-app-action";

/**
 * Sign-in page: "One account · two ways to work". The website (any phone or computer) and
 * the Windows app (counter billing without internet), each with a small picture.
 */
export async function PlatformCards() {
  const t = await getTranslations("Auth");
  const installer = await getDesktopInstaller();

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {/* Website */}
      <article className="flex h-full flex-col rounded-3xl border border-border bg-card/90 p-4 shadow-sm backdrop-blur transition-shadow hover:shadow-md sm:p-5">
        <div aria-hidden className="mb-3 overflow-hidden rounded-xl border border-border bg-muted/50">
          <div className="flex items-center gap-1.5 border-b border-border bg-card px-2.5 py-1.5">
            <span className="size-2 rounded-full bg-rose-300" />
            <span className="size-2 rounded-full bg-amber-300" />
            <span className="size-2 rounded-full bg-emerald-300" />
            <span className="ml-2 truncate rounded-full bg-muted px-2 py-0.5 text-[9px] text-muted-foreground">rxsync.vercel.app</span>
          </div>
          <div className="flex items-end gap-2 p-2.5">
            <div className="grid flex-1 grid-cols-3 gap-1.5">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-7 rounded-md bg-card shadow-sm" />
              ))}
              <span className="col-span-2 h-2 rounded-full bg-primary/25" />
              <span className="h-2 rounded-full bg-muted-foreground/15" />
            </div>
            {/* a phone next to the browser */}
            <span className="flex h-12 w-7 shrink-0 flex-col items-center gap-1 rounded-md border-2 border-foreground/70 bg-card p-1">
              <span className="h-1.5 w-full rounded-sm bg-primary/30" />
              <span className="h-1.5 w-full rounded-sm bg-muted-foreground/15" />
            </span>
          </div>
        </div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Globe className="size-4 text-primary" aria-hidden />
            {t("webTitle")}
          </h3>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">{t("webTag")}</span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("webText")}</p>
        <ul className="mt-2 space-y-1 text-[11px] text-foreground">
          {[t("webPoint1"), t("webPoint2")].map((p) => (
            <li key={p} className="flex items-center gap-1.5">
              <Check className="size-3.5 text-primary" aria-hidden /> {p}
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-3">
          <p className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/30 bg-primary/[0.04] px-3 text-xs font-medium text-primary">
            {t("webFooter")}
            <ArrowRight className="size-3.5 max-lg:rotate-[-90deg]" aria-hidden />
          </p>
        </div>
      </article>

      {/* Windows app */}
      <article className="flex h-full flex-col rounded-3xl border border-primary/30 bg-gradient-to-b from-primary/[0.07] to-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
        <div aria-hidden className="mb-3 overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-[#14532d] px-2.5 py-1.5">
            <span className="text-[9px] font-semibold text-white">RxSync</span>
            <span className="flex gap-1.5 text-[9px] leading-none text-white/70">
              <span>—</span>
              <span>▢</span>
              <span>✕</span>
            </span>
          </div>
          <div className="space-y-1.5 p-2.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
              <WifiOff className="size-3" /> {t("winTag")}
            </span>
            <div className="flex items-center justify-between gap-2">
              <span className="h-2 w-2/3 rounded-full bg-muted" />
              <span className="h-2 w-8 rounded-full bg-primary/30" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="h-2 w-1/2 rounded-full bg-muted" />
              <span className="h-2 w-8 rounded-full bg-primary/30" />
            </div>
          </div>
        </div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <MonitorDown className="size-4 text-primary" aria-hidden />
            {t("winTitle")}
          </h3>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
            {t("winTag")}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("winText")}</p>
        <ul className="mt-2 space-y-1 text-[11px] text-foreground">
          {[t("winPoint1"), t("winPoint2")].map((p) => (
            <li key={p} className="flex items-center gap-1.5">
              <Check className="size-3.5 text-primary" aria-hidden /> {p}
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-3">
          <WindowsAppAction
            available={installer !== null}
            labels={{
              download: t("winDownload"),
              meta: installer ? t("winMeta", { size: installer.sizeMb }) : "",
              soon: t("winSoon"),
              inApp: t("winInApp"),
            }}
          />
        </div>
      </article>
    </div>
  );
}
