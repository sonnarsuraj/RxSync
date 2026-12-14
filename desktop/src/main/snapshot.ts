import {
  applySnapshotDelta,
  getMeta,
  getSnapshotStoreId,
  replaceSnapshot,
} from './db';
import type { DesktopSnapshotPayload } from '../shared/types.ts';

const SNAPSHOT_STALE_MS = 5 * 60 * 1000;
/** Full copy at least this often (catches rows deleted on the server); changes-only otherwise. */
const FULL_SNAPSHOT_EVERY_MS = 6 * 60 * 60 * 1000;

function deltaSince(): string | null {
  const full = Date.parse(getMeta('last_full_snapshot_at') ?? '');
  const last = Date.parse(getMeta('last_snapshot_at') ?? '');
  if (!Number.isFinite(full) || !Number.isFinite(last)) return null;
  if (Date.now() - full > FULL_SNAPSHOT_EVERY_MS) return null;
  // One minute overlap so a change made during the last download isn't missed.
  return new Date(last - 60_000).toISOString();
}
let snapshotInFlight: Promise<boolean> | null = null;

export function isSnapshotStale(): boolean {
  const lastAt = getMeta('last_snapshot_at');
  if (!lastAt) return true;
  const age = Date.now() - new Date(lastAt).getTime();
  return !Number.isFinite(age) || age >= SNAPSHOT_STALE_MS;
}

export async function refreshSnapshot(
  ses: Electron.Session,
  siteUrl: string,
  force = false,
): Promise<boolean> {
  if (!force && !isSnapshotStale()) return true;
  if (snapshotInFlight) return snapshotInFlight;

  snapshotInFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000); // big stores on slow shop internet
    try {
      const fetchCopy = async (since: string | null) => {
        const url = since
          ? `${siteUrl}/api/desktop/snapshot?since=${encodeURIComponent(since)}`
          : `${siteUrl}/api/desktop/snapshot`;
        const res = await ses.fetch(url, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as DesktopSnapshotPayload;
        return data && data.store && Array.isArray(data.medicines)
          ? data
          : null;
      };
      const since = deltaSince();
      let data = await fetchCopy(since);
      if (!data) return false;
      // A different store signed in: changes-only makes no sense, take a full copy.
      if (data.delta && data.store.id !== getSnapshotStoreId()) {
        data = await fetchCopy(null);
        if (!data) return false;
      }
      if (data.delta) applySnapshotDelta(data);
      else replaceSnapshot(data);
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      snapshotInFlight = null;
    }
  })();

  return snapshotInFlight;
}
