import { contextBridge, ipcRenderer } from 'electron';
import type {
  DesktopStatus,
  PrintReceiptOptions,
  RxDesktopBridge,
  UpdateStatus,
} from '../shared/types';

declare const __APP_VERSION__: string | undefined;

const appVersion =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

const api: RxDesktopBridge = {
  isDesktop: true,
  version: appVersion,
  getStatus: () => ipcRenderer.invoke('desktop:get-status'),
  onStatus: (cb: (status: DesktopStatus) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      status: DesktopStatus,
    ) => {
      cb(status);
    };
    ipcRenderer.on('desktop:status', listener);
    return () => {
      ipcRenderer.removeListener('desktop:status', listener);
    };
  },
  signInWithGoogle: () => ipcRenderer.invoke('desktop:sign-in-google'),
  cancelGoogleSignIn: () => ipcRenderer.invoke('desktop:cancel-google-sign-in'),
  printReceipt: (html: string, opts?: PrintReceiptOptions) =>
    ipcRenderer.invoke('desktop:print-receipt', { html, opts }),
  listPrinters: () => ipcRenderer.invoke('desktop:list-printers'),
  getUpdateStatus: () => ipcRenderer.invoke('app:get-update-status'),
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, s: UpdateStatus) =>
      cb(s);
    ipcRenderer.on('desktop:update-status', listener);
    return () => {
      ipcRenderer.removeListener('desktop:update-status', listener);
    };
  },
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  openAppSettings: () => ipcRenderer.invoke('app:open-settings'),
  openOfflineCounter: () => ipcRenderer.invoke('desktop:open-offline-counter'),
  openOnlineSite: () => ipcRenderer.invoke('offline:open-online-site'),
  getOfflineSnapshotSummary: () =>
    ipcRenderer.invoke('offline:get-snapshot-summary'),
  searchOfflineMedicines: (query: string) =>
    ipcRenderer.invoke('offline:search-medicines', query),
  searchOfflineCustomers: (query: string) =>
    ipcRenderer.invoke('offline:search-customers', query),
  saveOfflineBill: (input) => ipcRenderer.invoke('offline:save-bill', input),
  listPendingBills: () => ipcRenderer.invoke('offline:list-pending-bills'),
  getPrinterSettings: () => ipcRenderer.invoke('offline:get-printer-settings'),
  savePrinterSettings: (settings) =>
    ipcRenderer.invoke('offline:save-printer-settings', settings),
  printOfflineBill: (clientRequestId: string) =>
    ipcRenderer.invoke('offline:print-bill', clientRequestId),
  listCashiers: () => ipcRenderer.invoke('offline:list-cashiers'),
  unlockCashier: (userId: string, pin: string) =>
    ipcRenderer.invoke('offline:unlock-cashier', userId, pin),
  lockCashier: () => ipcRenderer.invoke('offline:lock-cashier'),
  setOfflinePin: (pin: string) => ipcRenderer.invoke('offline:set-pin', pin),
  reportRendererError: (message: string, stack?: string) =>
    ipcRenderer.invoke('offline:report-error', message, stack),
};

contextBridge.exposeInMainWorld('rxDesktop', api);
