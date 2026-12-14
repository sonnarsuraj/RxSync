import { BrowserWindow } from 'electron';
import os from 'node:os';
import {
  getBackoffDelayMs,
  pickNextSendableBill,
} from '../shared/outbox-logic.ts';
import {
  getLegacyRegisteredDevice,
  getRegisteredDevice,
  listSendableOutboxRows,
  listUnreportedRefused,
  markOutboxReported,
  markOutboxRejected,
  markOutboxSent,
  markOutboxTransientError,
  setRegisteredDevice,
  type StoredOutboxPayload,
} from './db';
import { refreshSnapshot } from './snapshot';

let sendingInFlight = false;
let retryTimer: NodeJS.Timeout | null = null;
let registerInFlight: Promise<boolean> | null = null;
/** Store signed in right now (from the last ping). Bills of other stores wait until it signs in again. */
let signedInStoreId: number | null = null;

export function setSignedInStoreId(storeId: number | null): void {
  signedInStoreId = storeId;
}

export async function ensureDeviceRegistered(
  ses: Electron.Session,
  siteUrl: string,
  storeId: number,
): Promise<boolean> {
  if (registerInFlight) return registerInFlight;
  registerInFlight = (async () => {
    // The server only reuses a device id that belongs to this store, so the old
    // store-less id is a safe hint: another store's id simply gets a new device.
    const existing =
      getRegisteredDevice(storeId) ?? getLegacyRegisteredDevice();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await ses.fetch(`${siteUrl}/api/desktop/register-device`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(existing ? { deviceId: existing.deviceId } : {}),
          name: os.hostname() || 'RxSync Windows PC',
        }),
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const data = (await res.json()) as {
        deviceId?: string;
        deviceNo?: number;
      };
      if (
        data.deviceId &&
        typeof data.deviceNo === 'number' &&
        data.deviceNo > 0
      ) {
        setRegisteredDevice(storeId, {
          deviceId: data.deviceId,
          deviceNo: data.deviceNo,
        });
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      registerInFlight = null;
    }
  })();

  return registerInFlight;
}

/** Tell the owner's dashboard about bills the server refused (this store's only). */
async function reportRefusedBills(
  ses: Electron.Session,
  siteUrl: string,
): Promise<void> {
  if (signedInStoreId === null) return;
  for (const row of listUnreportedRefused()) {
    const bill = JSON.parse(row.payload) as StoredOutboxPayload;
    if (bill.storeId !== undefined && bill.storeId !== signedInStoreId)
      continue;
    try {
      const res = await ses.fetch(`${siteUrl}/api/desktop/report-refused`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: bill.deviceId ?? null,
          clientRequestId: bill.clientRequestId,
          invoiceNo: bill.invoiceNo,
          soldAt: bill.soldAt,
          payable: bill.payable,
          reason: row.reason.slice(0, 500),
          payload: bill,
        }),
      });
      if (res.ok) markOutboxReported(row.id);
      else break;
    } catch {
      break;
    }
  }
}

export function stopOutboxSender(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export async function triggerOutboxSend(
  ses: Electron.Session,
  siteUrl: string,
  onProgress: () => void,
  getMainWindow: () => BrowserWindow | null,
): Promise<void> {
  if (sendingInFlight) return;
  sendingInFlight = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  let sentAny = false;

  try {
    for (;;) {
      // Only this store's bills (old bills without a store go with whoever is signed in).
      const sendable = listSendableOutboxRows().filter((row) => {
        const sid = (JSON.parse(row.payload) as StoredOutboxPayload).storeId;
        return (
          sid === undefined ||
          (signedInStoreId !== null && sid === signedInStoreId)
        );
      });
      const next = pickNextSendableBill(sendable);
      if (!next) break;

      const payload = JSON.parse(next.payload) as StoredOutboxPayload;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);

      try {
        const res = await ses.fetch(`${siteUrl}/api/desktop/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientRequestId: payload.clientRequestId,
            soldAt: payload.soldAt,
            deviceId: payload.deviceId,
            invoiceNo: payload.invoiceNo,
            billedBy: payload.userId ?? null,
            customerId: payload.customerId,
            discountAmount: payload.discountAmount,
            paymentMode: payload.paymentMode,
            amountPaid: payload.amountPaid,
            cashPortion: payload.cashPortion,
            roundOff: payload.roundOff,
            prescriptionNote: payload.prescriptionNote,
            doctorName: payload.doctorName,
            doctorRegNo: payload.doctorRegNo,
            items: payload.items.map((it) => ({
              medicine_id: it.medicine_id,
              batch_id: it.batch_id,
              quantity: it.quantity,
              free_quantity: it.free_quantity,
              discount_percent: it.discount_percent,
              unit_price: it.unit_price,
            })),
          }),
          signal: controller.signal,
        });

        const body = (await res.json().catch(() => ({}))) as {
          saleId?: number;
          invoiceNo?: string;
          rejected?: boolean;
          error?: string;
        };

        if (res.ok && typeof body.saleId === 'number') {
          markOutboxSent(
            next.id,
            body.saleId,
            body.invoiceNo ?? payload.invoiceNo,
          );
          sentAny = true;
          onProgress();
          continue;
        }

        // Only the server's explicit "refused" (bad data / not allowed) stops retrying. Anything
        // else - plan lapsed, signed out, server down - is retried, so no bill is given up on.
        if (body.rejected === true) {
          markOutboxRejected(
            next.id,
            body.error || 'Bill was not accepted by the server.',
          );
          onProgress();
          continue;
        }

        // Transient / server / auth error: record attempt and back off.
        markOutboxTransientError(
          next.id,
          body.error || `Server returned ${res.status}`,
        );
        onProgress();
        const delayMs = getBackoffDelayMs(next.attempts + 1);
        retryTimer = setTimeout(() => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            void triggerOutboxSend(ses, siteUrl, onProgress, getMainWindow);
          }
        }, delayMs);
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error';
        markOutboxTransientError(next.id, msg);
        onProgress();
        const delayMs = getBackoffDelayMs(next.attempts + 1);
        retryTimer = setTimeout(() => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            void triggerOutboxSend(ses, siteUrl, onProgress, getMainWindow);
          }
        }, delayMs);
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    await reportRefusedBills(ses, siteUrl);

    if (sentAny) {
      await refreshSnapshot(ses, siteUrl, true);
      onProgress();
    }
  } finally {
    sendingInFlight = false;
  }
}
