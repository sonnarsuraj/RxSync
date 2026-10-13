"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Event the chat widget listens for (src/components/chat-widget.tsx). */
export const OPEN_ASSISTANT_EVENT = "rxsync:open-assistant";

/**
 * Small header button that opens the RxSync Assistant on touch devices (phones, tablets,
 * iPads), where the floating round button is hidden because it sat on top of buttons and
 * lists. Desktop keeps the floating button, so this stays hidden there.
 * "pointer: coarse" means the PRIMARY input is a finger, so it also covers an iPad in
 * landscape and in desktop-site mode, which a screen-width breakpoint would miss.
 */
export function AssistantTrigger() {
  const t = useTranslations("Chat");
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t("openLabel")}
      title={t("openLabel")}
      onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT))}
      className="hidden size-9 text-primary max-md:inline-flex [@media(pointer:coarse)]:inline-flex"
    >
      <MessageCircle className="size-5" />
    </Button>
  );
}
