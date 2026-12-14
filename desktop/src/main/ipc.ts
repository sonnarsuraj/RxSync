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
  getActiveCashier,
  listCashiers,
  lockCashier,
  setOfflinePin,
  unlockCashier,
} from './cashiers';
import { reportError } from './crash-report';
import {
  buildOutboxReceiptHtml,
  getOfflineSnapshotSummary,
  getPrinterSettings,
  listPendingOutboxBills,
  saveOfflineBillTransaction,
  searchOfflineCustomers,
  searchOfflineMedicines,
  setPrinterSettings,
} from './db';
import {
  broadcastStatus,
  getCurrentStatus,
  openOfflineCounterWindow,
  openOnlineSiteWindow,
} from './net-status';
import { printReceiptHtml } from './print';
import { checkForUpdates, getUpdateStatus, installUpdate } from './updater';
import { openSettingsWindow } from './settings-window';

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

const PrinterSettingsSchema = z.object({
  printerName: z.string().max(256).nullable(),
  paperSize: z.enum(['80mm', 'a4']),
});

const UuidSchema = z.string().uuid();
const PinSchema = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits.');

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
  ses: Electron.Session,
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

  ipcMain.handle(
    'desktop:print-receipt',
    async (event, rawArgs: unknown): Promise<void> => {
      assertAllowedSender(event, siteOrigin);
      const parsed = PrintReceiptSchema.parse(rawArgs);
      await printReceiptHtml(parsed.html, parsed.opts, ses);
    },
  );

  ipcMain.handle('app:get-update-status', (event) => {
    assertAllowedSender(event, siteOrigin);
    return getUpdateStatus();
  });

  ipcMain.handle('app:check-for-updates', (event) => {
    assertAllowedSender(event, siteOrigin);
    checkForUpdates();
  });

  ipcMain.handle('app:install-update', (event) => {
    assertAllowedSender(event, siteOrigin);
    return installUpdate();
  });

  ipcMain.handle('app:open-settings', (event) => {
    assertAllowedSender(event, siteOrigin);
    openSettingsWindow(ses, getMainWindow());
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
      return getOfflineSnapshotSummary(getActiveCashier());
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
    const result = saveOfflineBillTransaction(input, getActiveCashier());
    broadcastStatus(getMainWindow());
    return result;
  });

  ipcMain.handle('offline:list-pending-bills', (event) => {
    assertOfflineOrigin(event);
    return listPendingOutboxBills();
  });

  ipcMain.handle('offline:get-printer-settings', (event) => {
    assertOfflineOrigin(event);
    return getPrinterSettings();
  });

  ipcMain.handle(
    'offline:save-printer-settings',
    (event, rawSettings: unknown) => {
      assertOfflineOrigin(event);
      const settings = PrinterSettingsSchema.parse(rawSettings);
      setPrinterSettings(settings);
    },
  );

  ipcMain.handle('offline:list-cashiers', (event) => {
    assertOfflineOrigin(event);
    return listCashiers();
  });

  ipcMain.handle(
    'offline:unlock-cashier',
    (event, rawUserId: unknown, rawPin: unknown) => {
      assertOfflineOrigin(event);
      const userId = UuidSchema.parse(rawUserId);
      const pin = PinSchema.parse(rawPin);
      return unlockCashier(userId, pin);
    },
  );

  ipcMain.handle('offline:lock-cashier', (event) => {
    assertOfflineOrigin(event);
    lockCashier();
  });

  ipcMain.handle('offline:set-pin', (event, rawPin: unknown) => {
    assertOfflineOrigin(event);
    setOfflinePin(PinSchema.parse(rawPin), getCurrentStatus().online);
  });

  ipcMain.handle(
    'offline:report-error',
    (event, rawMsg: unknown, rawStack: unknown) => {
      assertOfflineOrigin(event);
      const message = z.string().min(1).max(2000).parse(rawMsg);
      const stack = z
        .string()
        .max(8000)
        .optional()
        .parse(rawStack ?? undefined);
      reportError(message, 'offline-counter', stack);
    },
  );

  ipcMain.handle('offline:print-bill', async (event, rawId: unknown) => {
    assertOfflineOrigin(event);
    const id = UuidSchema.parse(rawId);
    const html = buildOutboxReceiptHtml(id);
    const { printerName } = getPrinterSettings();
    await printReceiptHtml(
      html,
      {
        silent: Boolean(printerName),
        ...(printerName ? { printer: printerName } : {}),
      },
      ses,
    );
  });
}
