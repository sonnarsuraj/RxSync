import { BrowserWindow, net, powerMonitor } from 'electron';
import { APP_ORIGIN } from '../shared/config.ts';
import type { DesktopStatus } from '../shared/types.ts';
import { app } from 'electron';
import {
  getMeta,
  getOutboxCounts,
  getPendingOutboxCount,
  getRegisteredDevice,
  setMeta,
} from './db';
import {
  ensureDeviceRegistered,
  setSignedInStoreId,
  stopOutboxSender,
  triggerOutboxSend,
} from './outbox';
import { refreshSnapshot } from './snapshot';

interface PingResponse {
  ok: boolean;
  serverTime: string;
  signedIn: boolean;
  storeId: number | null;
  role: string | null;
  canBill: boolean;
}

const PING_INTERVAL_MS = 20_000;
const PING_TIMEOUT_MS = 5_000;

let isOnline = net.isOnline();
let consecutiveFailures = 0;
let lastStatusKey = '';
let lastStatusAt = 0;
let pingTimer: NodeJS.Timeout | null = null;
let onOnlineCallback: (() => void) | null = null;

export function getCurrentStatus(): DesktopStatus {
  return {
    online: isOnline,
    pendingBills: getPendingOutboxCount(),
    lastSnapshotAt: getMeta('last_snapshot_at'),
  };
}

export function broadcastStatus(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('desktop:status', getCurrentStatus());
}

function injectOfflineBanner(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const currentUrl = win.webContents.getURL();
  if (!currentUrl || currentUrl.startsWith(APP_ORIGIN)) return;

  const script = `(() => {
    if (document.getElementById('rx-desktop-offline-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'rx-desktop-offline-banner';
    bar.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:2147483646;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:12px;padding:12px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 12px 30px rgba(0,0,0,0.25);font-family:system-ui,sans-serif;font-size:13px;';
    const text = document.createElement('span');
    text.textContent = 'No internet — bills are saved on this computer.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Open Offline Counter';
    btn.style.cssText = 'background:#10b981;color:#052e16;border:none;border-radius:8px;padding:6px 12px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;';
    btn.onclick = () => {
      if (window.rxDesktop && typeof window.rxDesktop.openOfflineCounter === 'function') {
        void window.rxDesktop.openOfflineCounter();
      }
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss');
    close.style.cssText = 'background:transparent;color:#94a3b8;border:none;font-size:16px;cursor:pointer;padding:0 4px;';
    close.onclick = () => bar.remove();
    bar.append(text, btn, close);
    document.body.appendChild(bar);
  })();`;
  void win.webContents.executeJavaScript(script).catch(() => {});
}

function removeOfflineBanner(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  void win.webContents
    .executeJavaScript(
      `document.getElementById('rx-desktop-offline-banner')?.remove();`,
    )
    .catch(() => {});
}

export function openOfflineCounterWindow(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return;
  void win.loadURL(`${APP_ORIGIN}/index.html`);
}

export function openOnlineSiteWindow(
  win: BrowserWindow | null,
  siteUrl: string,
): void {
  if (!win || win.isDestroyed()) return;
  void win.loadURL(`${siteUrl}/dashboard`);
}

export async function checkConnectivityOnce(
  ses: Electron.Session,
  siteUrl: string,
  getMainWindow: () => BrowserWindow | null,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);

  try {
    // The owner's dashboard shows each computer's waiting / refused bills.
    // Sent only when the counts change or every 5 minutes (not every 20 s) to spare the server.
    const device = getRegisteredDevice();
    const counts = getOutboxCounts();
    const countsKey = `${device?.deviceId}|${counts.pending}|${counts.refused}`;
    const sendStatus =
      device !== null &&
      (countsKey !== lastStatusKey || Date.now() - lastStatusAt > 5 * 60_000);
    if (sendStatus) {
      lastStatusKey = countsKey;
      lastStatusAt = Date.now();
    }
    const statusQuery =
      sendStatus && device
        ? `?device=${device.deviceId}&pending=${counts.pending}&refused=${counts.refused}&v=${encodeURIComponent(app.getVersion())}`
        : '';
    const res = await ses.fetch(`${siteUrl}/api/desktop/ping${statusQuery}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    // The server answered, so the internet works. An answer we can't use (website without the
    // desktop routes yet, sign-in page, error page) must not show "No internet": stay online and
    // simply skip sending/downloading until the server gives a real ping answer.
    let data: PingResponse | null = null;
    if (res.ok) {
      data = (await res.json().catch(() => null)) as PingResponse | null;
    }
    if (!data?.ok) {
      const wasOfflineNoPing = !isOnline;
      isOnline = true;
      consecutiveFailures = 0;
      const w = getMainWindow();
      if (w) removeOfflineBanner(w);
      if (wasOfflineNoPing) broadcastStatus(w);
      return true;
    }

    const wasOffline = !isOnline;
    isOnline = true;
    consecutiveFailures = 0;

    if (data.serverTime) {
      setMeta('last_online_check_at', data.serverTime);
      // How wrong this computer's clock is (server time is the truth).
      const skew = Date.parse(data.serverTime) - Date.now();
      if (Number.isFinite(skew))
        setMeta('clock_skew_ms', String(Math.round(skew)));
    }

    const win = getMainWindow();
    if (win) removeOfflineBanner(win);

    setSignedInStoreId(data.signedIn ? data.storeId : null);
    if (data.signedIn && data.canBill && data.storeId) {
      await ensureDeviceRegistered(ses, siteUrl, data.storeId);
      await triggerOutboxSend(
        ses,
        siteUrl,
        () => broadcastStatus(getMainWindow()),
        getMainWindow,
      );
      const updated = await refreshSnapshot(ses, siteUrl, false);
      if (updated || wasOffline) {
        broadcastStatus(win);
      }
    } else if (wasOffline) {
      broadcastStatus(win);
    }

    if (wasOffline && onOnlineCallback) {
      onOnlineCallback();
    }
    return true;
  } catch {
    consecutiveFailures += 1;
    if (consecutiveFailures >= 2 && isOnline) {
      isOnline = false;
      const win = getMainWindow();
      broadcastStatus(win);
      if (win) injectOfflineBanner(win);
    }
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function startNetMonitor(opts: {
  ses: Electron.Session;
  siteUrl: string;
  getMainWindow: () => BrowserWindow | null;
  onOnline?: () => void;
}): void {
  onOnlineCallback = opts.onOnline ?? null;

  const runCheck = () => {
    void checkConnectivityOnce(opts.ses, opts.siteUrl, opts.getMainWindow);
  };

  if (pingTimer) clearInterval(pingTimer);
  pingTimer = setInterval(runCheck, PING_INTERVAL_MS);

  powerMonitor.on('resume', runCheck);

  const win = opts.getMainWindow();
  if (win) {
    win.webContents.on(
      'did-fail-load',
      (_event, errorCode, _desc, validatedURL, isMainFrame) => {
        if (!isMainFrame) return;
        // -3 is ERR_ABORTED (normal navigation cancellation)
        if (errorCode === -3) return;
        if (validatedURL.startsWith(APP_ORIGIN)) return;
        isOnline = false;
        broadcastStatus(win);
        openOfflineCounterWindow(win);
      },
    );

    win.webContents.on('did-finish-load', () => {
      const url = win.webContents.getURL();
      try {
        if (new URL(url).origin === new URL(opts.siteUrl).origin) {
          runCheck();
        }
      } catch {
        // Ignore invalid URLs.
      }
      broadcastStatus(win);
    });
  }

  runCheck();
}

export function stopNetMonitor(): void {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  stopOutboxSender();
}
