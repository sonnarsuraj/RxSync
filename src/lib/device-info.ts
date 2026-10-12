export type DeviceClass = "desktop" | "mobile";

export type DeviceInfo = { deviceClass: DeviceClass; label: string };

// Same pattern use-is-mobile-device.ts uses client-side, so "mobile" means the same
// thing in the UI and in the session limit. Phones and tablets (Android/iOS) count as
// mobile. iPadOS 13+ reports a Mac user agent by default, so an iPad in desktop mode
// counts as a computer — a user-agent limitation, not something we can detect.
const MOBILE_UA_PATTERN = /Android|iPhone|iPod|iPad/i;

/**
 * Classifies a request's user agent and builds a short human label ("Chrome on
 * Windows") for the "you're already logged in on..." prompt. A user agent can be
 * spoofed, so this is a fair-use guard, not a security boundary.
 */
export function parseDevice(userAgent: string | null | undefined): DeviceInfo {
  const ua = userAgent ?? "";
  const deviceClass: DeviceClass = MOBILE_UA_PATTERN.test(ua) ? "mobile" : "desktop";

  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "Browser";

  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPod/.test(ua)
        ? "iPhone"
        : /iPad/.test(ua)
          ? "iPad"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "";

  return { deviceClass, label: os ? `${browser} on ${os}` : browser };
}

/** Whole minutes since an ISO timestamp (never negative). A helper, not inline, so server components stay render-pure. */
export function minutesSince(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
}

/** ISO timestamp `ms` milliseconds ago. */
export function isoAgo(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}
