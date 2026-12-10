import { app, BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { isAllowedIpcOrigin } from '../shared/security';
import type { DesktopStatus, PrinterInfo } from '../shared/types';
import { cancelGoogleSignIn, startGoogleSignIn } from './auth';

const PrintReceiptSchema = z.object({
  html: z.string().min(1).max(2_000_000),
  opts: z
    .object({
      printer: z.string().min(1).max(256).optional(),
      silent: z.boolean().optional(),
    })
    .optional(),
});

function assertAllowedSender(
  event: Electron.IpcMainInvokeEvent,
  siteOrigin: string,
): void {
  const origin = event.senderFrame?.origin;
  if (!isAllowedIpcOrigin(origin, siteOrigin)) {
    throw new Error(
      `Blocked IPC call from disallowed origin: ${String(origin)}`,
    );
  }
}

export function registerIpcHandlers(
  siteOrigin: string,
  siteUrl: string,
  getMainWindow: () => BrowserWindow | null,
): void {
  ipcMain.handle('desktop:get-status', (event): DesktopStatus => {
    assertAllowedSender(event, siteOrigin);
    return {
      online: true,
      pendingBills: 0,
      lastSnapshotAt: null,
    };
  });

  ipcMain.handle(
    'desktop:list-printers',
    async (event): Promise<PrinterInfo[]> => {
      assertAllowedSender(event, siteOrigin);
      const printers = await event.sender.getPrintersAsync();
      return printers.map((p) => ({
        name: p.name,
        isDefault: Boolean((p as { isDefault?: boolean }).isDefault),
      }));
    },
  );

  ipcMain.handle('desktop:sign-in-google', async (event): Promise<void> => {
    assertAllowedSender(event, siteOrigin);
    const win = getMainWindow();
    if (!win || win.isDestroyed()) {
      throw new Error('Main window is not available.');
    }
    await startGoogleSignIn(win, siteUrl);
  });

  ipcMain.handle('desktop:cancel-google-sign-in', (event): void => {
    assertAllowedSender(event, siteOrigin);
    cancelGoogleSignIn(getMainWindow());
  });

  ipcMain.handle('desktop:print-receipt', (event, rawArgs: unknown): void => {
    assertAllowedSender(event, siteOrigin);
    PrintReceiptSchema.parse(rawArgs);
    throw new Error('Silent receipt printing will be enabled in Phase 5.');
  });

  ipcMain.handle('desktop:get-version', (event): string => {
    assertAllowedSender(event, siteOrigin);
    return app.getVersion();
  });
}
