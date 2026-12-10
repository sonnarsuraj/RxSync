import crypto from 'node:crypto';
import path from 'node:path';
import { app, BrowserWindow, shell } from 'electron';
import { DEEP_LINK_SCHEME } from '../shared/config.ts';
import {
  isAllowedExternalUrl,
  parseDesktopAuthDeepLink,
} from '../shared/security.ts';

let pendingState: string | null = null;

export function registerDeepLinkProtocol(): void {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  }
}

export function findDeepLinkInArgv(argv: string[]): string | null {
  for (let i = argv.length - 1; i >= 0; i -= 1) {
    const arg = argv[i];
    if (typeof arg === 'string' && arg.startsWith(`${DEEP_LINK_SCHEME}://`)) {
      return arg;
    }
  }
  return null;
}

function showSigningInOverlay(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const script = `(() => {
    if (document.getElementById('rx-desktop-auth-overlay')) return;
    const el = document.createElement('div');
    el.id = 'rx-desktop-auth-overlay';
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,0.55);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;';
    const card = document.createElement('div');
    card.style.cssText = 'background:#ffffff;color:#0f172a;border-radius:14px;padding:24px 28px;max-width:340px;width:90%;text-align:center;box-shadow:0 20px 45px rgba(0,0,0,0.2);';
    const title = document.createElement('p');
    title.textContent = 'Signing you in…';
    title.style.cssText = 'margin:0 0 8px;font-size:16px;font-weight:700;';
    const sub = document.createElement('p');
    sub.textContent = 'Finish signing in with Google in your browser.';
    sub.style.cssText = 'margin:0 0 18px;font-size:13px;color:#475569;';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Cancel';
    btn.style.cssText = 'border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;border-radius:8px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer;';
    btn.onclick = () => {
      el.remove();
      if (window.rxDesktop && typeof window.rxDesktop.cancelGoogleSignIn === 'function') {
        void window.rxDesktop.cancelGoogleSignIn();
      }
    };
    card.append(title, sub, btn);
    el.appendChild(card);
    document.body.appendChild(el);
  })();`;
  void win.webContents.executeJavaScript(script).catch(() => {});
}

function removeSigningInOverlay(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  void win.webContents
    .executeJavaScript(
      `document.getElementById('rx-desktop-auth-overlay')?.remove();`,
    )
    .catch(() => {});
}

export async function startGoogleSignIn(
  win: BrowserWindow,
  siteUrl: string,
): Promise<void> {
  pendingState = crypto.randomBytes(24).toString('base64url');
  const signInUrl = `${siteUrl}/desktop/sign-in?state=${encodeURIComponent(pendingState)}`;
  if (!isAllowedExternalUrl(signInUrl)) {
    pendingState = null;
    throw new Error('Invalid sign-in URL');
  }
  showSigningInOverlay(win);
  await shell.openExternal(signInUrl);
}

export function cancelGoogleSignIn(win: BrowserWindow | null): void {
  pendingState = null;
  if (win) removeSigningInOverlay(win);
}

export function handleAuthDeepLink(
  rawUrl: string,
  win: BrowserWindow | null,
  siteUrl: string,
): boolean {
  const parsed = parseDesktopAuthDeepLink(rawUrl);
  if (!parsed || !pendingState || parsed.state !== pendingState) {
    return false;
  }

  pendingState = null;
  if (!win || win.isDestroyed()) return false;

  removeSigningInOverlay(win);
  if (win.isMinimized()) win.restore();
  win.focus();

  void win.loadURL(
    `${siteUrl}/desktop/complete?code=${encodeURIComponent(parsed.code)}`,
  );
  return true;
}
