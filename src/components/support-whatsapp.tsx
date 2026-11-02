"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { buildWhatsAppShareUrl, SUPPORT_HOURS_TEXT, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";

/** The WhatsApp mark (brand glyph). */
export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

type Variant = "row" | "icon" | "text" | "pill";

/**
 * One-tap chat with RxSync support on WhatsApp. The message is pre-filled with the store and the page the user is on,
 * so support can help without asking where they are. A plain wa.me link: no WhatsApp API involved.
 *   row  - full row with a title and a hint (menus); `compact` shrinks it to the icon (collapsed sidebar)
 *   icon - round icon button (header)
 *   text - inline link (login and similar pages)
 */
export function SupportWhatsAppLink({
  variant = "row",
  compact = false,
  storeName,
  className,
  onClick,
  labelKey = "supportChat",
  note,
}: {
  variant?: Variant;
  compact?: boolean;
  storeName?: string;
  className?: string;
  onClick?: () => void;
  /** Which label the text variant shows (a problem report or setup help reads differently from plain chat). */
  labelKey?: "supportChat" | "supportReport" | "supportSetup";
  /** Extra detail added to the prefilled message (an error reference, the import that failed...). */
  note?: string;
}) {
  const t = useTranslations("Common");
  const pathname = usePathname() ?? "";
  const lines = ["Hi RxSync support, I need help."];
  if (storeName) lines.push(`Store: ${storeName}`);
  if (pathname.startsWith("/dashboard") || pathname.startsWith("/admin")) lines.push(`Page: ${pathname}`);
  if (note) lines.push(note);
  const href = buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, lines.join("\n"));
  const common = { href, target: "_blank", rel: "noopener noreferrer", onClick } as const;

  if (variant === "icon") {
    return (
      <a
        {...common}
        aria-label={t("supportChat")}
        title={`${t("supportChat")} · ${t("supportChatSub")}`}
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition-transform hover:scale-105 active:scale-95",
          className,
        )}
      >
        <WhatsAppIcon className="size-[1.15rem]" />
      </a>
    );
  }

  // Header pill: icon + label from sm up, a round icon on phones (label stays for screen readers).
  if (variant === "pill") {
    return (
      <a
        {...common}
        aria-label={t("supportChat")}
        title={`${t("supportChat")} · ${t("supportChatSub")}`}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 text-xs font-semibold text-[#128C7E] transition-colors hover:bg-[#25D366]/20 dark:text-[#25D366] sm:px-3",
          className,
        )}
      >
        <WhatsAppIcon className="size-4 shrink-0" />
        <span className="max-sm:sr-only">{t("supportChat")}</span>
      </a>
    );
  }

  if (variant === "text") {
    return (
      <a {...common} className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-[#128C7E] hover:underline dark:text-[#25D366]", className)}>
        <WhatsAppIcon className="size-4 shrink-0" />
        <span className="min-w-0">{t(labelKey)}</span>
      </a>
    );
  }

  if (compact) {
    return (
      <a
        {...common}
        aria-label={t("supportChat")}
        title={t("supportChat")}
        className={cn("mx-auto inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-[#128C7E] transition-colors hover:bg-muted dark:text-[#25D366]", className)}
      >
        <WhatsAppIcon className="size-[1.25rem]" />
      </a>
    );
  }

  return (
    <a
      {...common}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-muted active:scale-[0.98]",
        className,
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#25D366]/15 text-[#128C7E] dark:text-[#25D366]">
        <WhatsAppIcon className="size-4" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[0.8125rem] font-medium text-foreground">{t("supportChat")}</span>
        <span className="block truncate text-xs text-muted-foreground">{SUPPORT_HOURS_TEXT ?? t("supportChatSub")}</span>
      </span>
    </a>
  );
}
