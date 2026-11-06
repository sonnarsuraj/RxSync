"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Languages } from "lucide-react";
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

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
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

  return (
    <Select value={locale} onValueChange={handleChange} disabled={isPending}>
      <SelectTrigger
        className={
          compact
            ? // data-[size=default]:h-9 is needed: the select's own data-[size=default]:h-10 beats a plain h-9, which left this 40px tall.
              "w-9 h-9 data-[size=default]:h-9 justify-center gap-0 rounded-full border-none bg-transparent p-0 [&>svg]:hidden"
            : "w-[7.5rem]"
        }
        aria-label="Language"
      >
        {compact ? (
          <span className="flex items-center justify-center"><Languages className="h-4 w-4" aria-hidden /></span>
        ) : (
          <SelectValue>
            {(value: string | null) => (value ? localeLabels[value as Locale] : "")}
          </SelectValue>
        )}
      </SelectTrigger>
      <SelectContent>
        {locales.map((code) => (
          <SelectItem key={code} value={code}>
            {localeLabels[code]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
