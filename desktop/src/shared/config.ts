export const DEFAULT_RXSYNC_URL = 'https://rxsync.vercel.app';

export const APP_SCHEME = 'app';
export const APP_HOST = 'rxsync';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

export const DEEP_LINK_SCHEME = 'rxsync';
export const SESSION_PARTITION = 'persist:rxsync';
export const APP_USER_MODEL_ID = 'com.squirrel.RxSync.RxSync';

/** Receipts sent to the printer: styles and inline images only, nothing that runs. */
export const PRINT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

export const OFFLINE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'";

declare const __RXSYNC_URL__: string | undefined;

export function resolveSiteUrl(override?: string): string {
  const raw = (
    override ??
    (typeof __RXSYNC_URL__ !== 'undefined' ? __RXSYNC_URL__ : undefined) ??
    DEFAULT_RXSYNC_URL
  ).trim();
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Invalid RXSYNC_URL protocol: ${parsed.protocol}`);
  }
  return parsed.toString().replace(/\/$/, '');
}
