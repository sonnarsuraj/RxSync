import Image from "next/image";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showIcon?: boolean;
  iconSize?: number;
  priority?: boolean;
  iconOnly?: boolean;
}

/**
 * Clean, lightweight RxSync Brand Logo.
 * Combines the official high-DPI squircle icon with the bold "RxSync" wordmark.
 * Uses adaptive emerald/lime colors that look sharp on both cream (light) and dark canvases.
 */
export function BrandLogo({
  className,
  size = "md",
  showIcon = true,
  iconSize,
  priority = false,
  iconOnly = false,
}: BrandLogoProps) {
  const iconPx = iconSize ?? (size === "sm" ? 22 : size === "lg" ? 30 : 26);
  const textClass =
    size === "sm"
      ? "text-base font-extrabold"
      : size === "lg"
      ? "text-2xl font-black"
      : "text-xl font-black";

  return (
    <span className={cn("inline-flex items-center gap-2 shrink-0 select-none", className)}>
      {showIcon ? (
        <Image
          src="/icons/pwa-192.png"
          alt="RxSync"
          width={iconPx}
          height={iconPx}
          priority={priority}
          style={{ width: `${iconPx}px`, height: `${iconPx}px` }}
          className="rounded-md object-contain shrink-0 shadow-2xs"
        />
      ) : null}
      {iconOnly ? null : <span className={cn("font-heading tracking-tight leading-none text-[#14532d] dark:text-emerald-400", textClass)}>
        Rx<span className="text-[#84cc16]">Sync</span>
      </span>}
    </span>
  );
}
