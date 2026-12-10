import { app, autoUpdater, BrowserWindow } from 'electron';
import { updateElectronApp, UpdateSourceType } from 'update-electron-app';
import { getPendingOutboxCount } from './db';

let updateDownloaded = false;

function showUpdateReadyBanner(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const script = `(() => {
    if (document.getElementById('rx-desktop-update-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'rx-desktop-update-bar';
    bar.style.cssText = 'position:fixed;top:12px;right:16px;z-index:2147483646;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;padding:10px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 10px 25px rgba(0,0,0,0.2);font-family:system-ui,sans-serif;font-size:13px;';
    const msg = document.createElement('span');
    msg.textContent = 'New version ready';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Restart';
    btn.style.cssText = 'background:#10b981;color:#052e16;border:none;border-radius:6px;padding:5px 10px;font-weight:700;font-size:12px;cursor:pointer;';
    btn.onclick = async () => {
      if (window.rxDesktop && typeof window.rxDesktop.restartToUpdate === 'function') {
        const res = await window.rxDesktop.restartToUpdate();
        if (!res.ok && res.reason) {
          msg.textContent = res.reason;
        }
      }
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.style.cssText = 'background:transparent;color:#94a3b8;border:none;font-size:16px;cursor:pointer;';
    close.onclick = () => bar.remove();
    bar.append(msg, btn, close);
    document.body.appendChild(bar);
  })();`;
  void win.webContents.executeJavaScript(script).catch(() => {});
}

export function initAutoUpdater(
  getMainWindow: () => BrowserWindow | null,
): void {
  if (!app.isPackaged) return;

  updateElectronApp({
    updateSource: {
      type: UpdateSourceType.ElectronPublicUpdateService,
      repo: 'sonnarsuraj/RxSync',
    },
    updateInterval: '10 minutes',
    notifyUser: false,
  });

  autoUpdater.on('update-downloaded', () => {
    updateDownloaded = true;
    const win = getMainWindow();
    if (win) showUpdateReadyBanner(win);
  });
}

export function tryRestartToUpdate(): { ok: boolean; reason?: string } {
  if (!updateDownloaded) {
    return { ok: false, reason: 'No update ready yet.' };
  }
  const pending = getPendingOutboxCount();
  if (pending > 0) {
    return {
      ok: false,
      reason: `${pending} ${pending === 1 ? 'bill is' : 'bills are'} waiting to send — sending first.`,
    };
  }
  autoUpdater.quitAndInstall();
  return { ok: true };
}
