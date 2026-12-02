// Sorts a browser crash into what it really is, before it is logged as an app bug (seen in /admin/errors):
//  - "stale-build": the tab was opened before a deploy and asked for a code chunk the new build no longer has
//    ("Failed to load chunk …"). One reload fetches the new build and the page works, so the error screen does that.
//  - "network": the request never completed (Safari says "Load failed", Chrome "Failed to fetch"): the connection,
//    not the app. The retry screen still shows; it just isn't logged as a bug.
//  - "app": everything else, logged as before.

export type ClientErrorKind = "stale-build" | "network" | "app";

const STALE_BUILD = [
  /ChunkLoadError/i,
  /Loading chunk [\w-]+ failed/i,
  /Failed to load chunk/i,
  /Loading CSS chunk/i,
  /Importing a module script failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
];
const NETWORK = [/^Load failed$/i, /^Failed to fetch$/i, /^NetworkError when attempting to fetch resource\.?$/i, /^Network request failed$/i, /^TypeError: (Load failed|Failed to fetch)$/i];

export function classifyClientError(error: { name?: string; message?: string } | null | undefined): ClientErrorKind {
  const name = error?.name ?? "";
  const message = (error?.message ?? "").trim();
  if (name === "ChunkLoadError" || STALE_BUILD.some((re) => re.test(message))) return "stale-build";
  if (NETWORK.some((re) => re.test(message))) return "network";
  return "app";
}

const RELOAD_KEY = "rxsync_stale_build_reload_at";
const RELOAD_GUARD_MS = 2 * 60 * 1000;

/**
 * For a "stale-build" crash: reload once to pick up the new build. Returns false (caller shows the error screen and
 * logs it) when a reload was already tried in the last 2 minutes, so a chunk that is really missing can't loop.
 */
export function reloadOnceForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // no storage (private mode): don't risk a loop
  }
  window.location.reload();
  return true;
}
