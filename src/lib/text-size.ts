// Dashboard text-size preference. Per device (cookie, same as the locale) so a
// counter PC and a phone can differ. The CSS that turns a level into a root
// font size lives in globals.css ("Text size" block) — keep the ids in sync.

export const TEXT_SIZES = ["standard", "comfortable", "large", "xlarge"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** Change this one constant to move everyone who hasn't picked a size. */
export const DEFAULT_TEXT_SIZE: TextSize = "standard";

export const TEXT_SIZE_COOKIE = "rxsync_text_size";

/** Root font-size multiplier per level (mirrors globals.css; used for previews). */
export const TEXT_SIZE_SCALE: Record<TextSize, number> = {
  standard: 1,
  comfortable: 1.125,
  large: 1.25,
  xlarge: 1.375,
};

export function parseTextSize(value: string | null | undefined): TextSize {
  return (TEXT_SIZES as readonly string[]).includes(value ?? "")
    ? (value as TextSize)
    : DEFAULT_TEXT_SIZE;
}
