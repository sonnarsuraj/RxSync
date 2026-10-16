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
    return (
      <Image
        src="/icon.png"
        alt="RxSync"
        width={width ?? 32}
        height={height ?? 32}
        priority={priority}
        className={cn("rounded-lg shadow-sm shrink-0 object-contain", className)}
      />
    );
  }

  const defaultWidth = variant === "header" ? 140 : 200;
  // Aspect ratio is 1024 : 969 (~0.946)
  const defaultHeight = Math.round(((height ?? defaultWidth) * 969) / 1024);

  const lightSrc =
    variant === "header"
      ? "/images/rxsync-logo-light-header.png"
      : "/images/rxsync-logo-light.png";

  const darkSrc =
    variant === "header"
      ? "/images/rxsync-logo-dark-header.png"
      : "/images/rxsync-logo-dark.png";

  const targetWidth = width ?? defaultWidth;
  const targetHeight = height ?? defaultHeight;

  return (
    <span className={cn("inline-flex items-center shrink-0", className)}>
      {/* Light Mode Logo — visible when device/app is light */}
      <Image
        src={lightSrc}
        alt={alt}
        width={targetWidth}
        height={targetHeight}
        priority={priority}
        style={{ width: `${targetWidth}px`, height: "auto" }}
        className="brand-logo-light object-contain"
      />
      {/* Dark Mode Logo — visible when mobile/tablet/desktop or app is in dark mode */}
      <Image
        src={darkSrc}
        alt={alt}
        width={targetWidth}
        height={targetHeight}
        priority={priority}
        style={{ width: `${targetWidth}px`, height: "auto" }}
        className="brand-logo-dark object-contain"
      />
    </span>
  );
}
