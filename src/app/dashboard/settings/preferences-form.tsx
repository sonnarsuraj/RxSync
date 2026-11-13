"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/components/theme-provider";
import { useLocale, useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { locales, localeLabels, type Locale } from "@/i18n/config";
import { setLocale } from "@/lib/actions/locale";
import { useTextSize } from "@/components/text-size-provider";
import { TEXT_SIZES, TEXT_SIZE_SCALE, type TextSize } from "@/lib/text-size";
import { cn } from "@/lib/utils";

export function PreferencesForm() {
  const t = useTranslations("Settings");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { theme, setTheme } = useTheme();
  const { size: textSize, setSize: setTextSize } = useTextSize();
  const sizeLabels: Record<TextSize, string> = {
    standard: t("textSizeStandard"),
    comfortable: t("textSizeComfortable"),
    large: t("textSizeLarge"),
    xlarge: t("textSizeXLarge"),
  };
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (isMounted) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mounted flag: render theme-dependent controls only after hydration to avoid a server/client mismatch
      setMounted(true);
    }
    return () => {
      isMounted = false;
    };
  }, []);

  function handleLanguageChange(next: string | null) {
    if (!next || next === locale) return;
    startTransition(async () => {
      await setLocale(next as Locale);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("preferencesTitle")}</CardTitle>
        <CardDescription>{t("preferencesDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label>{t("language")}</Label>
          <Select value={locale} onValueChange={handleLanguageChange} disabled={isPending}>
            <SelectTrigger>
              <SelectValue>{() => localeLabels[locale as Locale]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {locales.map((code) => (
                <SelectItem key={code} value={code}>
                  {localeLabels[code]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label>{t("theme")}</Label>
          <Select
            value={mounted ? (theme ?? "system") : "system"}
            onValueChange={(v) => v && setTheme(v)}
          >
            <SelectTrigger>
              <SelectValue>
                {() =>
                  ({
                    light: t("themeLight"),
                    dark: t("themeDark"),
                    system: t("themeSystem"),
                  })[mounted ? (theme ?? "system") : "system"]
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="light">{t("themeLight")}</SelectItem>
              <SelectItem value="dark">{t("themeDark")}</SelectItem>
              <SelectItem value="system">{t("themeSystem")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label id="text-size-label">{t("textSize")}</Label>
          <div
            role="radiogroup"
            aria-labelledby="text-size-label"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {TEXT_SIZES.map((level) => {
              const selected = level === textSize;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTextSize(level)}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors",
                    selected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span
                    className="font-heading font-bold leading-none"
                    style={{ fontSize: `${18 * TEXT_SIZE_SCALE[level]}px` }}
                    aria-hidden
                  >
                    Aa
                  </span>
                  <span className="text-xs font-semibold">{sizeLabels[level]}</span>
                </button>
              );
            })}
          </div>
          <p
            className="rounded-lg bg-muted/60 px-3 py-2 text-foreground"
            style={{ fontSize: `${14 * TEXT_SIZE_SCALE[textSize]}px` }}
          >
            {t("textSizeSample")}
          </p>
          <p className="text-xs text-muted-foreground">{t("textSizeHint")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
