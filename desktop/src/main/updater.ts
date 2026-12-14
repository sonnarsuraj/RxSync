import { app, autoUpdater, BrowserWindow, net, Notification } from 'electron';
import type { UpdateStatus } from '../shared/types.ts';

// Automatic updates from this repo's GitHub Releases (published by CI on every push that
// changes desktop/), served through the free update.electronjs.org feed (public repo).
// Windows (Squirrel) downloads a found update by itself; we tell the user when it's ready
// and install on "Restart and update". Bills waiting to send are kept: they live in the
// local database, which updates never touch.

const REPO = 'sonnarsuraj/RxSync';
const CHECK_EVERY_MS = 30 * 60 * 1000;

let status: UpdateStatus = {
  state: 'idle',
  current: app.getVersion(),
  latest: null,
  notes: null,
  publishedAt: null,
  checkedAt: null,
  error: null,
};
let onChange: ((s: UpdateStatus) => void) | null = null;
let openSettings: (() => void) | null = null;
let notifiedVersion: string | null = null;

let busySince = 0;

function set(patch: Partial<UpdateStatus>): void {
  if (
    (patch.state === 'checking' || patch.state === 'downloading') &&
    patch.state !== status.state
  ) {
    busySince = Date.now();
  }
  status = { ...status, ...patch };
  onChange?.(status);
}

export function getUpdateStatus(): UpdateStatus {
  return status;
}

/** Latest release name + notes for the settings screen ("What's new"). Best effort. */
async function loadLatestRelease(): Promise<void> {
  try {
    const res = await net.fetch(
      `https://api.github.com/repos/${REPO}/releases/latest`,
      {
        headers: { Accept: 'application/vnd.github+json' },
      },
    );
    if (!res.ok) return;
    const rel = (await res.json()) as {
      tag_name?: string;
      body?: string | null;
      published_at?: string | null;
    };
    const latest = (rel.tag_name ?? '').replace(/^[^0-9]*/, '') || null;
    set({
      latest,
      notes: rel.body ? rel.body.slice(0, 4000) : null,
      publishedAt: rel.published_at ?? null,
    });
  } catch {
    // offline: keep what we had
  }
}

function notifyReady(version: string): void {
  if (notifiedVersion === version || !Notification.isSupported()) return;
  notifiedVersion = version;
  const n = new Notification({
    title: `RxSync ${version} is ready`,
    body: 'Restart RxSync to finish the update. Your bills are kept safe.',
  });
  n.on('click', () => openSettings?.());
  n.show();
}

function showReadyBar(win: BrowserWindow | null, version: string): void {
  if (!win || win.isDestroyed()) return;
  const script = `(() => {
    if (document.getElementById('rx-desktop-update-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'rx-desktop-update-bar';
    bar.style.cssText = 'position:fixed;top:12px;right:16px;z-index:2147483646;background:#065f46;color:#ecfdf5;border-radius:12px;padding:10px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 10px 25px rgba(0,0,0,0.25);font-family:system-ui,sans-serif;font-size:13px;';
    const msg = document.createElement('span');
    msg.textContent = ${JSON.stringify(`New RxSync ${version} is ready`)};
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Restart and update';
    btn.style.cssText = 'background:#ecfdf5;color:#065f46;border:none;border-radius:8px;padding:6px 12px;font-weight:700;font-size:12px;cursor:pointer;';
    btn.onclick = () => window.rxDesktop && window.rxDesktop.installUpdate && window.rxDesktop.installUpdate();
    const later = document.createElement('button');
    later.type = 'button';
    later.textContent = 'Later';
    later.style.cssText = 'background:transparent;color:#a7f3d0;border:none;font-size:12px;cursor:pointer;';
    later.onclick = () => bar.remove();
    bar.append(msg, btn, later);
    document.body.appendChild(bar);
  })();`;
  void win.webContents.executeJavaScript(script).catch(() => {});
}

export function checkForUpdates(): void {
  if (!app.isPackaged) {
    set({ state: 'dev', checkedAt: new Date().toISOString() });
    return;
  }
  // A download that never finished (internet dropped mid-way) must not block checking forever.
  const stuck =
    (status.state === 'checking' || status.state === 'downloading') &&
    Date.now() - busySince > 45 * 60 * 1000;
  if (
    !stuck &&
    (status.state === 'checking' ||
      status.state === 'downloading' ||
      status.state === 'ready')
  ) {
    if (status.state === 'ready') void loadLatestRelease();
    return;
  }
  set({ state: 'checking', error: null });
  void loadLatestRelease();
  try {
    autoUpdater.checkForUpdates();
  } catch (err) {
    set({
      state: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function installUpdate(): { ok: boolean; reason?: string } {
  if (status.state !== 'ready') {
    return { ok: false, reason: 'No update is ready yet.' };
  }
  autoUpdater.quitAndInstall();
  return { ok: true };
}

export function initAutoUpdater(opts: {
  getMainWindow: () => BrowserWindow | null;
  broadcast: (s: UpdateStatus) => void;
  openSettings: () => void;
}): void {
  onChange = opts.broadcast;
  openSettings = opts.openSettings;
  if (!app.isPackaged) {
    set({ state: 'dev' });
    return;
  }

  autoUpdater.setFeedURL({
    url: `https://update.electronjs.org/${REPO}/${process.platform}-${process.arch}/${app.getVersion()}`,
  });

  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-available', () =>
    set({ state: 'downloading', checkedAt: new Date().toISOString() }),
  );
  autoUpdater.on('update-not-available', () =>
    set({ state: 'up-to-date', checkedAt: new Date().toISOString() }),
  );
  autoUpdater.on('update-downloaded', (_event, _notes, releaseName) => {
    const version =
      (releaseName ?? '').replace(/^[^0-9]*/, '') || status.latest || 'update';
    set({
      state: 'ready',
      latest: version,
      checkedAt: new Date().toISOString(),
    });
    notifyReady(version);
    showReadyBar(opts.getMainWindow(), version);
  });
  autoUpdater.on('error', (err) =>
    set({
      state: 'error',
      error: err?.message ?? 'Update failed',
      checkedAt: new Date().toISOString(),
    }),
  );

  // The very first start after installing holds a file lock for a while (Squirrel): wait.
  const firstRun = process.argv.includes('--squirrel-firstrun');
  setTimeout(checkForUpdates, firstRun ? 90_000 : 15_000);
  setInterval(checkForUpdates, CHECK_EVERY_MS);

  // Re-show the "ready" bar whenever a page loads (website or offline counter).
  const win = opts.getMainWindow();
  win?.webContents.on('did-finish-load', () => {
    if (status.state === 'ready' && status.latest)
      showReadyBar(opts.getMainWindow(), status.latest);
  });
}
