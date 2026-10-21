"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { OPEN_MENU_EVENT } from "@/lib/menu-events";

/**
 * Hamburger in the top bar, right beside the profile icon, phones only (the sidebar covers bigger screens). It opens
 * the same menu the navigation component owns, via a window event, so the header stays a server component.
 */
export function MobileMenuButton({ below = "sm" }: { /** The breakpoint at which a sidebar takes over and this button hides. */ below?: "sm" | "md" }) {
  const t = useTranslations("Nav");
  return (
    <button
      type="button"
      aria-label={t("menuOpen")}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
      className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-muted active:scale-95 ${below === "md" ? "md:hidden" : "sm:hidden"}`}
    >
      <Menu className="size-5" strokeWidth={1.9} />
    </button>
  );
}
