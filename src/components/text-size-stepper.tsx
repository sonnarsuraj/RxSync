"use client";

import { useTranslations } from "next-intl";
import { useOptionalTextSize } from "@/components/text-size-provider";
import { TEXT_SIZES } from "@/lib/text-size";
import { cn } from "@/lib/utils";

const stepButton =
  "inline-flex h-8 min-w-8 items-center justify-center px-2 font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

/** Header A− / A+ — one step at a time through the same levels as Settings. */
export function TextSizeStepper() {
  const t = useTranslations("Settings");
  const ctx = useOptionalTextSize();
  if (!ctx) return null;
  const { size, setSize } = ctx;
  const index = TEXT_SIZES.indexOf(size);

  return (
    <div
      role="group"
      aria-label={t("textSize")}
      className="hidden items-center overflow-hidden rounded-lg border border-border bg-card sm:inline-flex"
    >
      <button
        type="button"
        aria-label={t("textSizeSmaller")}
        title={t("textSizeSmaller")}
        disabled={index <= 0}
        onClick={() => setSize(TEXT_SIZES[index - 1])}
        className={cn(stepButton, "text-xs")}
      >
        A
        <span aria-hidden>−</span>
      </button>
      <span className="h-4 w-px bg-border" aria-hidden />
      <button
        type="button"
        aria-label={t("textSizeLarger")}
        title={t("textSizeLarger")}
        disabled={index >= TEXT_SIZES.length - 1}
        onClick={() => setSize(TEXT_SIZES[index + 1])}
        className={cn(stepButton, "text-base")}
      >
        A
        <span aria-hidden>+</span>
      </button>
    </div>
  );
}
