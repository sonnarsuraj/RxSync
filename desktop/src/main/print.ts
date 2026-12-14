import crypto from 'node:crypto';
import { BrowserWindow } from 'electron';
import { APP_ORIGIN } from '../shared/config.ts';
import type { PrintReceiptOptions } from '../shared/types.ts';
import { buildLockedWebPreferences } from './window';

const printJobs = new Map<string, string>();

export function getPrintJobHtml(pathname: string): string | null {
  const match = /^\/__print\/([a-f0-9-]+)\.html$/.exec(pathname);
  if (!match) return null;
  return printJobs.get(match[1]) ?? null;
}

export async function printReceiptHtml(
  html: string,
  opts: PrintReceiptOptions | undefined,
  ses: Electron.Session,
): Promise<void> {
  const jobId = crypto.randomUUID();
  printJobs.set(jobId, html);

  // A receipt is plain HTML: no bridge to the app (no preload) and no scripts (PRINT_CSP),
  // so printed text can never call the offline counter's functions.
  const { preload: _noPreload, ...printPrefs } = buildLockedWebPreferences(ses);
  void _noPreload;
  const printWin = new BrowserWindow({
    show: false,
    width: 800,
    height: 900,
    webPreferences: { ...printPrefs, javascript: false },
  });

  try {
    await printWin.loadURL(`${APP_ORIGIN}/__print/${jobId}.html`);
    await new Promise<void>((resolve, reject) => {
      printWin.webContents.print(
        {
          silent: opts?.silent ?? true,
          printBackground: true,
          ...(opts?.printer ? { deviceName: opts.printer } : {}),
        },
        (success, failureReason) => {
          if (success) {
            resolve();
          } else {
            reject(new Error(failureReason || 'Print failed'));
          }
        },
      );
    });
  } finally {
    printJobs.delete(jobId);
    if (!printWin.isDestroyed()) {
      printWin.close();
    }
  }
}
