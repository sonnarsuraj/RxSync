import { BrowserWindow } from 'electron';
import { APP_ORIGIN } from '../shared/config.ts';
import { buildLockedWebPreferences } from './window';

// "App settings & updates": a small window of the offline app (app:// origin) showing the
// version, update status, what's new and this computer's details.

let settingsWin: BrowserWindow | null = null;

export function openSettingsWindow(
  ses: Electron.Session,
  parent: BrowserWindow | null,
): void {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 620,
    height: 720,
    minWidth: 480,
    minHeight: 520,
    title: 'RxSync — App settings & updates',
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    show: false,
    autoHideMenuBar: true,
    webPreferences: buildLockedWebPreferences(ses),
  });
  settingsWin.once('ready-to-show', () => settingsWin?.show());
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
  void settingsWin.loadURL(`${APP_ORIGIN}/index.html#settings`);
}
