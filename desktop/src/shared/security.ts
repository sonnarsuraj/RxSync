import path from 'node:path';
import { APP_ORIGIN, APP_SCHEME, DEEP_LINK_SCHEME } from './config.ts';

const ALLOWED_EXTERNAL_SCHEMES = new Set(['https:', 'mailto:', 'tel:', 'upi:']);

const ALLOWED_SITE_PERMISSIONS = new Set([
  'clipboard-sanitized-write',
  'notifications',
  'media',
]);

function getNormalizedOrigin(parsed: URL): string {
  if (parsed.origin !== 'null') return parsed.origin;
  // WHATWG URL returns 'null' for custom schemes in Node; reconstruct for app://
  if (parsed.protocol === `${APP_SCHEME}:` && parsed.host) {
    return `${parsed.protocol}//${parsed.host}`;
  }
  return 'null';
}

/**
 * Checks whether a URL's origin is in the app's allowlist (live site origin or app://).
 * Always parses with `new URL()` and compares `.origin` (never `startsWith`).
 */
export function isAllowedAppOrigin(
  rawUrl: string,
  siteOrigin: string,
): boolean {
  try {
    const parsed = new URL(rawUrl);
    const origin = getNormalizedOrigin(parsed);
    return origin === siteOrigin || origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

/**
 * Checks whether an IPC sender origin is allowed to invoke desktop bridge handlers.
 */
export function isAllowedIpcOrigin(
  origin: string | null | undefined,
  siteOrigin: string,
): boolean {
  if (!origin) return false;
  return origin === siteOrigin || origin === APP_ORIGIN;
}

/**
 * Validates that a URL is safe to hand off to `shell.openExternal`.
 */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Checks whether a permission request/check should be granted for the requesting origin.
 */
export function isAllowedPermission(
  permission: string,
  requestingOrigin: string | null | undefined,
  siteOrigin: string,
): boolean {
  if (!requestingOrigin) return false;
  try {
    const parsedOrigin = new URL(requestingOrigin).origin;
    if (parsedOrigin !== siteOrigin) return false;
    return ALLOWED_SITE_PERMISSIONS.has(permission);
  } catch {
    return false;
  }
}

const PRINTABLE_PATH_PATTERNS = [
  /^\/dashboard\/sales\/[^/]+\/invoice(?:\/receipt)?$/,
  /^\/dashboard\/customers\/[^/]+\/receipt\/[^/]+$/,
  /^\/subscription-receipt\/[^/]+$/,
  /^\/admin\/stores\/[^/]+\/export$/,
];

/**
 * Returns true for same-origin printable/export child windows or `about:blank`
 * (used by client-side print helpers like Schedule H register).
 */
export function isAllowedChildWindowUrl(
  rawUrl: string,
  siteOrigin: string,
): boolean {
  if (rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin !== siteOrigin) return false;
    return PRINTABLE_PATH_PATTERNS.some((re) => re.test(parsed.pathname));
  } catch {
    return false;
  }
}

/**
 * Resolves a request path under `app://rxsync/...` safely within `rendererRoot`.
 * Returns null if path traversal or invalid path is detected.
 */
export function resolveSafeRendererPath(
  requestUrl: string,
  rendererRoot: string,
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }
  if (getNormalizedOrigin(parsed) !== APP_ORIGIN) return null;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  const relativePath = decodedPath.replace(/^\/+/, '') || 'index.html';
  const normalizedRoot = path.resolve(rendererRoot);
  const resolvedTarget = path.resolve(normalizedRoot, relativePath);

  if (
    resolvedTarget !== normalizedRoot &&
    !resolvedTarget.startsWith(normalizedRoot + path.sep)
  ) {
    return null;
  }
  return resolvedTarget;
}

/**
 * Parses and validates an incoming `rxsync://auth?code=...&state=...` deep link.
 */
export function parseDesktopAuthDeepLink(
  rawUrl: string,
): { code: string; state: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${DEEP_LINK_SCHEME}:`) return null;
  if (parsed.hostname !== 'auth') return null;

  const code = parsed.searchParams.get('code') ?? '';
  const state = parsed.searchParams.get('state') ?? '';
  if (!/^[a-f0-9]{64}$/.test(code)) return null;
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(state)) return null;
  return { code, state };
}
