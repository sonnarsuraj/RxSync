import crypto from 'node:crypto';
import type { ActiveCashier, OfflineCashier } from '../shared/types.ts';
import { getDb, getMeta, getSnapshotStoreId, getSnapshotUserId } from './db';

// Offline PIN: lets a staff member bill on this computer while the internet is off, even if
// nobody is signed in. A PIN can only be set by the person signed in right now, with internet
// (so it belongs to a real, current account). It is checked only on this computer and never
// replaces the real password. Bills are recorded under the person who unlocked the counter.

const MAX_TRIES = 5;
const LOCK_MS = 5 * 60 * 1000;
/** Setting a PIN needs a fresh online check, proving the signed-in account is current. */
const FRESH_ONLINE_MS = 15 * 60 * 1000;

let active: ActiveCashier | null = null;

function hashPin(pin: string, salt: string): string {
  return crypto
    .scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 })
    .toString('hex');
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function getActiveCashier(): ActiveCashier | null {
  const storeId = getSnapshotStoreId();
  return active && active.storeId === storeId ? active : null;
}

export function lockCashier(): void {
  active = null;
}

export function listCashiers(): OfflineCashier[] {
  const storeId = getSnapshotStoreId();
  if (!storeId) return [];
  return getDb()
    .prepare(
      'SELECT user_id AS userId, name, role FROM cashiers WHERE store_id = ? ORDER BY name',
    )
    .all(storeId) as OfflineCashier[];
}

export function setOfflinePin(pin: string, online: boolean): void {
  if (!isValidPin(pin)) throw new Error('PIN must be 4 to 6 digits.');
  const storeId = getSnapshotStoreId();
  const userId = getSnapshotUserId();
  const userRaw = getMeta('user_json');
  if (!storeId || !userId || !userRaw) {
    throw new Error('Open RxSync once with internet to get started.');
  }
  const lastCheck = Date.parse(getMeta('last_online_check_at') ?? '');
  if (
    !online ||
    !Number.isFinite(lastCheck) ||
    Date.now() - lastCheck > FRESH_ONLINE_MS
  ) {
    throw new Error('Connect to the internet to set your PIN.');
  }
  const user = JSON.parse(userRaw) as { name?: string; role?: string };
  const salt = crypto.randomBytes(16).toString('hex');
  getDb()
    .prepare(
      `INSERT INTO cashiers (store_id, user_id, name, role, pin_salt, pin_hash, failed, locked_until, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)
       ON CONFLICT(store_id, user_id) DO UPDATE SET
         name = excluded.name, role = excluded.role, pin_salt = excluded.pin_salt,
         pin_hash = excluded.pin_hash, failed = 0, locked_until = NULL, updated_at = excluded.updated_at`,
    )
    .run(
      storeId,
      userId,
      user.name ?? 'Staff',
      user.role ?? 'staff',
      salt,
      hashPin(pin, salt),
      new Date().toISOString(),
    );
}

export function unlockCashier(userId: string, pin: string): OfflineCashier {
  const storeId = getSnapshotStoreId();
  if (!storeId)
    throw new Error('Open RxSync once with internet to get started.');
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM cashiers WHERE store_id = ? AND user_id = ?')
    .get(storeId, userId) as
    | {
        user_id: string;
        name: string;
        role: string;
        pin_salt: string;
        pin_hash: string;
        failed: number;
        locked_until: string | null;
      }
    | undefined;
  if (!row) throw new Error('This person has no offline PIN on this computer.');

  const lockedUntil = row.locked_until ? Date.parse(row.locked_until) : 0;
  if (lockedUntil > Date.now()) {
    const mins = Math.ceil((lockedUntil - Date.now()) / 60000);
    throw new Error(`Too many wrong tries. Try again in ${mins} min.`);
  }

  const ok =
    isValidPin(pin) &&
    crypto.timingSafeEqual(
      Buffer.from(hashPin(pin, row.pin_salt), 'hex'),
      Buffer.from(row.pin_hash, 'hex'),
    );
  if (!ok) {
    const failed = row.failed + 1;
    if (failed >= MAX_TRIES) {
      db.prepare(
        'UPDATE cashiers SET failed = 0, locked_until = ? WHERE store_id = ? AND user_id = ?',
      ).run(new Date(Date.now() + LOCK_MS).toISOString(), storeId, userId);
      throw new Error('Too many wrong tries. Try again in 5 min.');
    }
    db.prepare(
      'UPDATE cashiers SET failed = ? WHERE store_id = ? AND user_id = ?',
    ).run(failed, storeId, userId);
    throw new Error(`Wrong PIN. ${MAX_TRIES - failed} tries left.`);
  }

  db.prepare(
    'UPDATE cashiers SET failed = 0, locked_until = NULL WHERE store_id = ? AND user_id = ?',
  ).run(storeId, userId);
  active = { storeId, userId: row.user_id, name: row.name, role: row.role };
  return { userId: row.user_id, name: row.name, role: row.role };
}
