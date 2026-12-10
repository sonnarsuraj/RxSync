import { BrowserWindow } from 'electron';
import os from 'node:os';
import {
  getBackoffDelayMs,
  pickNextSendableBill,
} from '../shared/outbox-logic.ts';
import {
  getRegisteredDevice,
  listSendableOutboxRows,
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

export async function ensureDeviceRegistered(
  ses: Electron.Session,
  siteUrl: string,
): Promise<boolean> {
  if (registerInFlight) return registerInFlight;
  registerInFlight = (async () => {
    const existing = getRegisteredDevice();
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
        setRegisteredDevice({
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
      const next = pickNextSendableBill(listSendableOutboxRows());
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

        if (
          body.rejected ||
          (res.status >= 400 &&
            res.status < 500 &&
            res.status !== 401 &&
            res.status !== 429)
        ) {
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

    if (sentAny) {
      await refreshSnapshot(ses, siteUrl, true);
      onProgress();
    }
  } finally {
    sendingInFlight = false;
  }
}
