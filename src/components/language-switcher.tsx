"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { locales, localeLabels, type Locale } from "@/i18n/config";
import { setLocale } from "@/lib/actions/locale";
import { LANDING_PATH } from "@/lib/seo-paths";

export function LanguageSwitcher({
  compact = false,
  variant = "default",
  className,
}: {
  compact?: boolean;
  variant?: "default" | "clean" | "compact";
  className?: string;
}) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  function handleChange(next: string | null) {
    if (!next) return;
    startTransition(async () => {
      await setLocale(next as Locale);
      // The landing page has one address per language, so go to the chosen one instead of refreshing in place.
      if (pathname === "/" || pathname === "/hi" || pathname === "/mr") router.push(LANDING_PATH[next as Locale]);
      else router.refresh();
    });
  }

  const isCompact = variant === "compact" || (compact && variant !== "clean");
  const isClean = variant === "clean";

  return (
    <Select value={locale} onValueChange={handleChange} disabled={isPending}>
      <SelectTrigger
        className={
          isCompact
            ? "w-9 h-9 data-[size=default]:h-9 justify-center gap-0 rounded-full border-none bg-transparent p-0 [&>svg]:hidden"
            : isClean
            ? "w-auto h-8 data-[size=default]:h-8 gap-1.5 rounded-md border-none bg-transparent px-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer shadow-none focus-visible:ring-1"
            : "w-[7.5rem]"
        }
        aria-label="Language"
      >
        {isCompact ? (
          <span className="flex items-center justify-center text-[11px] font-semibold tracking-tight leading-none text-foreground" aria-hidden>
            अ/A
          </span>
        ) : isClean ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center rounded border border-border/80 bg-muted/60 px-1 py-0.5 text-[10px] font-semibold leading-none text-muted-foreground shrink-0" aria-hidden>
              अ/A
            </span>
            <span className="hidden sm:inline font-medium">{localeLabels[locale as Locale]}</span>
            <span className="inline sm:hidden uppercase font-semibold text-[11px]">{locale}</span>
          </span>
        ) : (
          <SelectValue>
            {(value: string | null) => (value ? localeLabels[value as Locale] : "")}
          </SelectValue>
        )}
      </SelectTrigger>
      <SelectContent align="end">
        {locales.map((code) => (
          <SelectItem key={code} value={code} className="cursor-pointer">
            <span className="flex items-center gap-2">
              <span className="font-medium">{localeLabels[code]}</span>
              {code === locale ? <span className="text-xs text-primary font-bold">✓</span> : null}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
