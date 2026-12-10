import Database from 'better-sqlite3';
import { app } from 'electron';
import path from 'node:path';
import { todayKeyIST } from '../shared/dates.ts';
import type {
  DesktopSnapshotPayload,
  OfflineMedicineSearchResult,
  OfflineSnapshotSummary,
  SnapshotBatch,
  SnapshotMedicine,
} from '../shared/types.ts';

let dbInstance: Database.Database | null = null;

const MAX_OFFLINE_AGE_MS = 72 * 60 * 60 * 1000;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;
  const dbPath = path.join(app.getPath('userData'), 'rxsync.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrateDb(db);
  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function migrateDb(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      generic_name TEXT,
      company TEXT,
      unit_label TEXT NOT NULL,
      pack_size INTEGER NOT NULL DEFAULT 1,
      secondary_pack_size INTEGER,
      secondary_unit_label TEXT,
      selling_price REAL NOT NULL,
      gst_percent REAL NOT NULL,
      hsn_code TEXT,
      drug_schedule TEXT,
      prescription_required INTEGER NOT NULL DEFAULT 0,
      barcode TEXT,
      rack_location TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_medicines_name ON medicines(name);
    CREATE INDEX IF NOT EXISTS idx_medicines_barcode ON medicines(barcode);

    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY,
      medicine_id INTEGER NOT NULL,
      batch_no TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      mrp REAL NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0,
      quantity_on_hand REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_batches_medicine ON batches(medicine_id, expiry_date, id);

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      credit_balance REAL NOT NULL DEFAULT 0,
      credit_limit REAL
    );
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);

    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      rejected_reason TEXT,
      sent_at TEXT,
      server_sale_id INTEGER,
      server_invoice_no TEXT
    );

    CREATE TABLE IF NOT EXISTS daily_counters (
      date_ist TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL
    );
  `);
}

export function getMeta(key: string): string | null {
  const row = getDb()
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setMeta(key: string, value: string): void {
  getDb()
    .prepare(
      'INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(key, value);
}

export function replaceSnapshot(snapshot: DesktopSnapshotPayload): void {
  const db = getDb();
  const insertMedicine = db.prepare(`
    INSERT INTO medicines (
      id, name, generic_name, company, unit_label, pack_size,
      secondary_pack_size, secondary_unit_label, selling_price, gst_percent,
      hsn_code, drug_schedule, prescription_required, barcode, rack_location
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertBatch = db.prepare(`
    INSERT INTO batches (id, medicine_id, batch_no, expiry_date, mrp, purchase_price, quantity_on_hand)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertCustomer = db.prepare(`
    INSERT INTO customers (id, name, phone, credit_balance, credit_limit)
    VALUES (?, ?, ?, ?, ?)
  `);
  const upsertMeta = db.prepare(
    'INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );

  const tx = db.transaction((data: DesktopSnapshotPayload) => {
    db.prepare('DELETE FROM batches').run();
    db.prepare('DELETE FROM medicines').run();
    db.prepare('DELETE FROM customers').run();

    for (const m of data.medicines) {
      insertMedicine.run(
        m.id,
        m.name,
        m.generic_name ?? null,
        m.company ?? null,
        m.unit_label ?? 'strip',
        m.pack_size ?? 1,
        m.secondary_pack_size ?? null,
        m.secondary_unit_label ?? null,
        m.selling_price ?? 0,
        m.gst_percent ?? 0,
        m.hsn_code ?? null,
        m.drug_schedule ?? null,
        m.prescription_required ? 1 : 0,
        m.barcode ?? null,
        m.rack_location ?? null,
      );
    }

    for (const b of data.batches) {
      insertBatch.run(
        b.id,
        b.medicine_id,
        b.batch_no,
        b.expiry_date,
        b.mrp ?? 0,
        b.purchase_price ?? 0,
        b.quantity_on_hand ?? 0,
      );
    }

    for (const c of data.customers) {
      insertCustomer.run(
        c.id,
        c.name,
        c.phone ?? null,
        c.credit_balance ?? 0,
        c.credit_limit ?? null,
      );
    }

    upsertMeta.run('store_json', JSON.stringify(data.store));
    upsertMeta.run('user_json', JSON.stringify(data.user));
    upsertMeta.run('account_json', JSON.stringify(data.account));
    upsertMeta.run('last_snapshot_at', data.snapshotAt);
    upsertMeta.run('last_online_check_at', data.account.checkedAt);
  });

  tx(snapshot);
}

export function getPendingOutboxCount(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) as count FROM outbox WHERE sent_at IS NULL')
    .get() as { count: number };
  return row.count;
}

export function getOfflineSnapshotSummary(): OfflineSnapshotSummary {
  const db = getDb();
  const snapshotAt = getMeta('last_snapshot_at');
  const lastOnlineCheckAt = getMeta('last_online_check_at');
  const storeRaw = getMeta('store_json');
  const userRaw = getMeta('user_json');
  const accountRaw = getMeta('account_json');

  if (!snapshotAt || !storeRaw || !userRaw || !accountRaw) {
    return {
      hasSnapshot: false,
      storeName: null,
      userName: null,
      snapshotAt: null,
      lastOnlineCheckAt,
      medicineCount: 0,
      batchCount: 0,
      billingLockedReason: 'no_snapshot',
    };
  }

  const store = JSON.parse(storeRaw) as { name?: string };
  const user = JSON.parse(userRaw) as { name?: string; canBill?: boolean };
  const account = JSON.parse(accountRaw) as {
    status?: string;
    checkedAt?: string;
  };

  const medCount = (
    db.prepare('SELECT COUNT(*) as c FROM medicines').get() as { c: number }
  ).c;
  const batchCount = (
    db
      .prepare(
        'SELECT COUNT(*) as c FROM batches WHERE quantity_on_hand > 0 AND expiry_date >= ?',
      )
      .get(todayKeyIST()) as { c: number }
  ).c;

  let billingLockedReason: OfflineSnapshotSummary['billingLockedReason'] = null;
  const checkAnchor = lastOnlineCheckAt ?? account.checkedAt ?? snapshotAt;
  const ageMs = Date.now() - new Date(checkAnchor).getTime();
  if (!Number.isFinite(ageMs) || ageMs > MAX_OFFLINE_AGE_MS) {
    billingLockedReason = 'expired_72h';
  } else if (
    !user.canBill ||
    (account.status !== 'active' && account.status !== 'trial')
  ) {
    billingLockedReason = 'account_blocked';
  }

  return {
    hasSnapshot: true,
    storeName: store.name ?? null,
    userName: user.name ?? null,
    snapshotAt,
    lastOnlineCheckAt,
    medicineCount: medCount,
    batchCount,
    billingLockedReason,
  };
}

export function searchOfflineMedicines(
  query: string,
): OfflineMedicineSearchResult[] {
  const db = getDb();
  const trimmed = query.trim();
  const todayIst = todayKeyIST();

  const medRows = trimmed
    ? (db
        .prepare(
          `SELECT * FROM medicines
           WHERE name LIKE ? OR generic_name LIKE ? OR barcode = ?
           ORDER BY name ASC
           LIMIT 40`,
        )
        .all(`%${trimmed}%`, `%${trimmed}%`, trimmed) as Array<
        Omit<SnapshotMedicine, 'prescription_required'> & {
          prescription_required: number;
        }
      >)
    : (db
        .prepare(`SELECT * FROM medicines ORDER BY name ASC LIMIT 40`)
        .all() as Array<
        Omit<SnapshotMedicine, 'prescription_required'> & {
          prescription_required: number;
        }
      >);

  if (medRows.length === 0) return [];

  const selectBatches = db.prepare(
    `SELECT * FROM batches
     WHERE medicine_id = ? AND quantity_on_hand > 0 AND expiry_date >= ?
     ORDER BY expiry_date ASC, id ASC`,
  );

  return medRows.map((row) => {
    const medicine: SnapshotMedicine = {
      ...row,
      prescription_required: Boolean(row.prescription_required),
    };
    const batches = selectBatches.all(medicine.id, todayIst) as SnapshotBatch[];
    const totalStock = batches.reduce((sum, b) => sum + b.quantity_on_hand, 0);
    return { medicine, totalStock, batches };
  });
}
