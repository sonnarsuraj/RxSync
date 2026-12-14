import { app, BrowserWindow, protocol, session } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import {
  APP_SCHEME,
  APP_USER_MODEL_ID,
  OFFLINE_CSP,
  PRINT_CSP,
  resolveSiteUrl,
  SESSION_PARTITION,
} from '../shared/config';
import { resolveSafeRendererPath } from '../shared/security';
import {
  findDeepLinkInArgv,
  handleAuthDeepLink,
  registerDeepLinkProtocol,
} from './auth';
import { closeDb, getDb, getPendingOutboxCount } from './db';
import { registerIpcHandlers } from './ipc';
import { startNetMonitor, stopNetMonitor } from './net-status';
import { getPrintJobHtml } from './print';
import { initAutoUpdater } from './updater';
import { openSettingsWindow } from './settings-window';
import { initCrashReporting, reportError } from './crash-report';
import {
  attachWebContentsLocks,
  createApplicationMenu,
  createMainWindow,
  installSessionSecurity,
} from './window';

declare const MAIN_WINDOW_VITE_NAME: string;

if (started) {
  app.quit();
}

app.setAppUserModelId(APP_USER_MODEL_ID);
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: false,
    },
  },
]);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let mainWindow: BrowserWindow | null = null;

function getRendererRoot(): string {
  const viteName =
    typeof MAIN_WINDOW_VITE_NAME !== 'undefined'
      ? MAIN_WINDOW_VITE_NAME
      : 'main_window';
  return path.join(__dirname, '..', 'renderer', viteName);
}

function registerAppProtocol(ses: Electron.Session): void {
  const rendererRoot = getRendererRoot();

  ses.protocol.handle(APP_SCHEME, async (request) => {
    try {
      const parsed = new URL(request.url);
      const printHtml = getPrintJobHtml(parsed.pathname);
      if (printHtml !== null) {
        return new Response(printHtml, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': PRINT_CSP,
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    } catch {
      return new Response('Forbidden', { status: 403 });
    }

    const filePath = resolveSafeRendererPath(request.url, rendererRoot);
    if (!filePath) {
      return new Response('Forbidden', { status: 403 });
    }

    try {
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
          'Content-Security-Policy': OFFLINE_CSP,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

if (gotSingleInstanceLock) {
  const siteUrl = resolveSiteUrl(process.env.RXSYNC_URL);
  const siteOrigin = new URL(siteUrl).origin;
  let pendingColdStartDeepLink = findDeepLinkInArgv(process.argv);

  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const deepLink = findDeepLinkInArgv(commandLine);
    if (deepLink) {
      handleAuthDeepLink(deepLink, mainWindow, siteUrl);
    }
  });

  app.on('web-contents-created', (_event, contents) => {
    const ses = session.fromPartition(SESSION_PARTITION);
    attachWebContentsLocks(contents, siteOrigin, ses);
  });

  app.whenReady().then(() => {
    registerDeepLinkProtocol();
    getDb();
    const ses = session.fromPartition(SESSION_PARTITION);
    installSessionSecurity(ses, siteOrigin);
    registerAppProtocol(ses);
    initCrashReporting(ses, siteUrl);
    registerIpcHandlers(siteOrigin, siteUrl, ses, () => mainWindow);
    createApplicationMenu(
      () => mainWindow,
      () => openSettingsWindow(ses, mainWindow),
    );

    mainWindow = createMainWindow(siteUrl, ses, getPendingOutboxCount);
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      if (details.reason !== 'clean-exit') {
        reportError(
          `Window crashed: ${details.reason} (exit ${details.exitCode})`,
          'main',
        );
      }
    });

    startNetMonitor({
      ses,
      siteUrl,
      getMainWindow: () => mainWindow,
    });
    initAutoUpdater({
      getMainWindow: () => mainWindow,
      // Every window (website, offline counter, settings) hears about update progress.
      broadcast: (s) => {
        for (const w of BrowserWindow.getAllWindows()) {
          if (!w.isDestroyed()) w.webContents.send('desktop:update-status', s);
        }
      },
      openSettings: () => openSettingsWindow(ses, mainWindow),
    });

    if (pendingColdStartDeepLink) {
      handleAuthDeepLink(pendingColdStartDeepLink, mainWindow, siteUrl);
      pendingColdStartDeepLink = null;
    }
  });

  app.on('will-quit', () => {
    stopNetMonitor();
    closeDb();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
