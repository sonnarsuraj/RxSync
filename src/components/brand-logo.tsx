import Image from "next/image";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  className?: string;
  variant?: "full" | "icon" | "header";
  width?: number;
  height?: number;
  priority?: boolean;
  alt?: string;
}

/**
 * Standard RxSync Brand Logo component.
 * Automatically switches between Light Mode and Dark Mode logo variants
 * based on the active theme or browser prefers-color-scheme.
 *
 * - "icon": The compact black squircle with glossy capsule leg (ideal for collapsed nav, favicons, avatars)
 * - "header": Medium 130-150px lockup with RxSync and Next-Gen Pharmacy POS
 * - "full": High-res primary brand lockup
 */
export function BrandLogo({
  className,
  variant = "full",
  width,
  height,
  priority = false,
  alt = "RxSync — Next-Gen Pharmacy POS",
}: BrandLogoProps) {
  if (variant === "icon") {
    const iconSize = height ?? width ?? 32;
    return (
      <Image
        src="/icon.png"
        alt="RxSync"
        width={iconSize}
        height={iconSize}
        priority={priority}
        style={{ width: `${iconSize}px`, height: `${iconSize}px` }}
        className={cn("rounded-lg shadow-sm shrink-0 object-contain", className)}
      />
    );
  }

  // "header" uses the horizontal brand lockup (545 × 160 px, ~3.406 aspect ratio)
  // "full" uses the stacked square master lockup (1024 × 969 px, ~1.057 aspect ratio)
  const isHeader = variant === "header";
  const aspectRatio = isHeader ? 545 / 160 : 1024 / 969;

  let targetHeight: number;
  let targetWidth: number;

  if (isHeader) {
    // Navbars are bounded vertically: default to standard 34px height (116px width)
    targetHeight = height ?? (width ? Math.round(width / aspectRatio) : 34);
    targetWidth = width ?? Math.round(targetHeight * aspectRatio);
  } else {
    // Stacked full logo: default to restrained 56px height
    targetHeight = height ?? (width ? Math.round(width / aspectRatio) : 56);
    targetWidth = width ?? Math.round(targetHeight * aspectRatio);
  }

  const lightSrc = isHeader
    ? "/images/rxsync-logo-light-header.png"
    : "/images/rxsync-logo-light.png";

  const darkSrc = isHeader
    ? "/images/rxsync-logo-dark-header.png"
    : "/images/rxsync-logo-dark.png";

  return (
    <span
      className={cn("inline-flex items-center shrink-0", className)}
      style={{ height: `${targetHeight}px`, width: `${targetWidth}px` }}
    >
      {/* Light Mode Logo — visible when device/app is light */}
      <Image
        src={lightSrc}
        alt={alt}
        width={targetWidth}
        height={targetHeight}
        priority={priority}
        style={{ width: `${targetWidth}px`, height: `${targetHeight}px` }}
        className="brand-logo-light object-contain max-h-full max-w-full"
      />
      {/* Dark Mode Logo — visible when mobile/tablet/desktop or app is in dark mode */}
      <Image
        src={darkSrc}
        alt={alt}
        width={targetWidth}
        height={targetHeight}
        priority={priority}
        style={{ width: `${targetWidth}px`, height: `${targetHeight}px` }}
        className="brand-logo-dark object-contain max-h-full max-w-full"
      />
    </span>
  );
}
