import { app, autoUpdater, BrowserWindow, dialog, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAllowedAppOrigin,
  isAllowedChildWindowUrl,
  isAllowedExternalUrl,
  isAllowedPermission,
} from '../shared/security';

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

const DEFAULT_WINDOW_STATE: WindowState = {
  width: 1280,
  height: 820,
};

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState(): WindowState {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<WindowState>;
    const width =
      typeof parsed.width === 'number' && parsed.width >= 640
        ? parsed.width
        : DEFAULT_WINDOW_STATE.width;
    const height =
      typeof parsed.height === 'number' && parsed.height >= 480
        ? parsed.height
        : DEFAULT_WINDOW_STATE.height;
    return {
      width,
      height,
      x: typeof parsed.x === 'number' ? parsed.x : undefined,
      y: typeof parsed.y === 'number' ? parsed.y : undefined,
      isMaximized: Boolean(parsed.isMaximized),
    };
  } catch {
    return { ...DEFAULT_WINDOW_STATE };
  }
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const isMaximized = win.isMaximized();
  const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
  const state: WindowState = {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    isMaximized,
  };
  try {
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(state), 'utf8');
  } catch {
    // Ignore non-fatal state persistence failures.
  }
}

export function buildLockedWebPreferences(
  ses: Electron.Session,
): Electron.WebPreferences {
  return {
    preload: path.join(__dirname, 'preload.cjs'),
    session: ses,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    webviewTag: false,
  };
}

export function installSessionSecurity(
  ses: Electron.Session,
  siteOrigin: string,
): void {
  ses.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      callback(
        isAllowedPermission(permission, details.requestingUrl, siteOrigin),
      );
    },
  );

  ses.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) => {
      return isAllowedPermission(permission, requestingOrigin, siteOrigin);
    },
  );
}

export function attachWebContentsLocks(
  contents: Electron.WebContents,
  siteOrigin: string,
  ses: Electron.Session,
): void {
  const handleExternalOrBlock = (event: Electron.Event, url: string) => {
    if (isAllowedAppOrigin(url, siteOrigin)) return;
    event.preventDefault();
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
  };

  contents.on('will-navigate', handleExternalOrBlock);
  contents.on('will-redirect', handleExternalOrBlock);

  contents.setWindowOpenHandler((details) => {
    if (isAllowedChildWindowUrl(details.url, siteOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 960,
          height: 760,
          autoHideMenuBar: true,
          webPreferences: buildLockedWebPreferences(ses),
        },
      };
    }
    if (isAllowedExternalUrl(details.url)) {
      void shell.openExternal(details.url);
    }
    return { action: 'deny' };
  });
}

export function createApplicationMenu(
  getMainWindow: () => BrowserWindow | null,
  openSettings: () => void,
): void {
  const viewSubmenu: Electron.MenuItemConstructorOptions[] = [
    { role: 'reload' },
    { role: 'forceReload' },
    { type: 'separator' },
    { role: 'resetZoom' },
    { role: 'zoomIn' },
    { role: 'zoomOut' },
  ];

  if (!app.isPackaged) {
    viewSubmenu.push({ type: 'separator' }, { role: 'toggleDevTools' });
  }

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            const win = getMainWindow();
            if (win && !win.isDestroyed()) {
              win.webContents.print();
            }
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: viewSubmenu,
    },
    {
      label: 'Help',
      submenu: [
        { label: 'App settings && updates…', click: () => openSettings() },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

export function createMainWindow(
  siteUrl: string,
  ses: Electron.Session,
  getPendingCount: () => number,
): BrowserWindow {
  const state = loadWindowState();
  const iconPath = path.join(app.getAppPath(), 'assets', 'icon.png');

  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 800,
    minHeight: 600,
    title: 'RxSync',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: buildLockedWebPreferences(ses),
  });

  if (state.isMaximized) {
    win.maximize();
  }

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  const persistState = () => saveWindowState(win);
  win.on('resize', persistState);
  win.on('move', persistState);
  let forceClose = false;
  // "Restart and update": bills are kept in the local database, so don't block the restart.
  autoUpdater.on('before-quit-for-update', () => {
    forceClose = true;
  });
  win.on('close', (event) => {
    persistState();
    if (forceClose) return;
    const pending = getPendingCount();
    if (pending > 0) {
      event.preventDefault();
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning',
        buttons: ['Keep open', 'Close'],
        defaultId: 0,
        cancelId: 0,
        title: 'RxSync',
        message: `${pending} ${pending === 1 ? 'bill is' : 'bills are'} not sent yet.`,
        detail:
          'They are safe on this computer and will be sent next time you open RxSync with internet.',
      });
      if (choice === 1) {
        forceClose = true;
        win.close();
      }
    }
  });

  void win.loadURL(siteUrl);
  return win;
}
