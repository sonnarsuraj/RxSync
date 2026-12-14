import { getMeta, replaceSnapshot } from './db';
import type { DesktopSnapshotPayload } from '../shared/types.ts';

const SNAPSHOT_STALE_MS = 5 * 60 * 1000;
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
      const res = await ses.fetch(`${siteUrl}/api/desktop/snapshot`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const data = (await res.json()) as DesktopSnapshotPayload;
      if (!data || !data.store || !Array.isArray(data.medicines)) {
        return false;
      }
      replaceSnapshot(data);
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
