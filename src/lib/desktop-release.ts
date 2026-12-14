// The Windows desktop app's installer, read from this repo's latest GitHub Release.
// Every "Windows app" link (landing page, app header, /download/windows) shows only
// once a release with a Setup .exe exists, so no link ever leads to a "not found" page.
// Cached for 10 minutes; a slow or failed GitHub answer just hides the links.

const REPO = "sonnarsuraj/RxSync";

export type DesktopInstaller = {
  /** Direct download of RxSyncSetup.exe. */
  url: string;
  /** "1.0.0" */
  version: string;
  /** Rounded size in MB, shown next to the button. */
  sizeMb: number;
};

export async function getDesktopInstaller(): Promise<DesktopInstaller | null> {
  // Emergency switch: NEXT_PUBLIC_DESKTOP_APP_LIVE=0 hides every link.
  if (process.env.NEXT_PUBLIC_DESKTOP_APP_LIVE === "0") return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const release = (await res.json()) as {
      tag_name?: string;
      assets?: { name: string; browser_download_url: string; size: number }[];
    };
    const setup = release.assets?.find((a) => /setup\.exe$/i.test(a.name));
    if (!setup?.browser_download_url.startsWith("https://github.com/")) return null;
    const version = (release.tag_name ?? "").replace(/^[^0-9]*/, "") || "1.0.0";
    return { url: setup.browser_download_url, version, sizeMb: Math.max(1, Math.round(setup.size / 1048576)) };
  } catch {
    return null;
  }
}
