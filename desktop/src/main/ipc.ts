import { app, BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { APP_ORIGIN } from '../shared/config.ts';
import { isAllowedIpcOrigin } from '../shared/security.ts';
import type {
  DesktopStatus,
  OfflineMedicineSearchResult,
  OfflineSnapshotSummary,
  PrinterInfo,
} from '../shared/types.ts';
import { cancelGoogleSignIn, startGoogleSignIn } from './auth';
import {
  getOfflineSnapshotSummary,
  listPendingOutboxBills,
  saveOfflineBillTransaction,
  searchOfflineCustomers,
  searchOfflineMedicines,
} from './db';
import {
  broadcastStatus,
  getCurrentStatus,
  openOfflineCounterWindow,
  openOnlineSiteWindow,
} from './net-status';

const PrintReceiptSchema = z.object({
  html: z.string().min(1).max(2_000_000),
  opts: z
    .object({
      printer: z.string().min(1).max(256).optional(),
      silent: z.boolean().optional(),
    })
    .optional(),
});

const SearchQuerySchema = z.string().max(120);

const SaveOfflineBillSchema = z.object({
  customerId: z.number().int().nullable(),
  discountAmount: z.number().min(0).max(1e9),
  paymentMode: z.enum(['cash', 'card', 'upi', 'credit']),
  amountPaid: z.number().min(0).max(1e9),
  cashPortion: z.number().positive().max(1e9).nullable(),
  roundOff: z.boolean(),
  prescriptionNote: z.string().max(500).nullable(),
  doctorName: z.string().max(200).nullable(),
  doctorRegNo: z.string().max(100).nullable(),
  items: z
    .array(
      z.object({
        medicineId: z.number().int().positive(),
        batchId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(100_000),
        freeQuantity: z.number().int().min(0).max(100_000),
        discountPercent: z.number().min(0).max(100),
        unitPrice: z.number().positive().max(1e9).optional(),
      }),
    )
    .min(1)
    .max(200),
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

function assertOfflineOrigin(event: Electron.IpcMainInvokeEvent): void {
  const origin = event.senderFrame?.origin;
  if (origin !== APP_ORIGIN) {
    throw new Error(
      `Blocked offline IPC call from non-app origin: ${String(origin)}`,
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
    return getCurrentStatus();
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

  ipcMain.handle('desktop:open-offline-counter', (event): void => {
    assertAllowedSender(event, siteOrigin);
    openOfflineCounterWindow(getMainWindow());
  });

  ipcMain.handle('offline:open-online-site', (event): void => {
    assertOfflineOrigin(event);
    openOnlineSiteWindow(getMainWindow(), siteUrl);
  });

  ipcMain.handle(
    'offline:get-snapshot-summary',
    (event): OfflineSnapshotSummary => {
      assertOfflineOrigin(event);
      return getOfflineSnapshotSummary();
    },
  );

  ipcMain.handle(
    'offline:search-medicines',
    (event, rawQuery: unknown): OfflineMedicineSearchResult[] => {
      assertOfflineOrigin(event);
      const query = SearchQuerySchema.parse(rawQuery);
      return searchOfflineMedicines(query);
    },
  );

  ipcMain.handle('offline:search-customers', (event, rawQuery: unknown) => {
    assertOfflineOrigin(event);
    const query = SearchQuerySchema.parse(rawQuery);
    return searchOfflineCustomers(query);
  });

  ipcMain.handle('offline:save-bill', (event, rawInput: unknown) => {
    assertOfflineOrigin(event);
    const input = SaveOfflineBillSchema.parse(rawInput);
    const result = saveOfflineBillTransaction(input);
    broadcastStatus(getMainWindow());
    return result;
  });

  ipcMain.handle('offline:list-pending-bills', (event) => {
    assertOfflineOrigin(event);
    return listPendingOutboxBills();
  });
}
