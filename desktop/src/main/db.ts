import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { app } from 'electron';
import path from 'node:path';
import {
  calculateBillTotals,
  capAtMrp,
  formatOfflineInvoiceNo,
  validateLineRate,
  type BillLineInput,
} from '../shared/billing.ts';
import { todayKeyIST } from '../shared/dates.ts';
import { buildReceiptHtml, type ReceiptPaperSize } from '../shared/receipt.ts';
import type {
  DesktopSnapshotPayload,
  OfflineMedicineSearchResult,
  OfflineSnapshotSummary,
  OutboxBillSummary,
  PrinterSettings,
  SavedOfflineBillResult,
  SaveOfflineBillInput,
  SnapshotBatch,
  SnapshotCustomer,
  SnapshotMedicine,
  SnapshotStore,
} from '../shared/types.ts';

let dbInstance: Database.Database | null = null;

const MAX_OFFLINE_AGE_MS = 72 * 60 * 60 * 1000;

export interface RegisteredDevice {
  deviceId: string;
  deviceNo: number;
}

export interface StoredOutboxPayload {
  clientRequestId: string;
  soldAt: string;
  deviceId: string;
  invoiceNo: string;
  customerId: number | null;
  customerName: string | null;
  discountAmount: number;
  paymentMode: 'cash' | 'card' | 'upi' | 'credit';
  amountPaid: number;
  cashPortion: number | null;
  roundOff: boolean;
  prescriptionNote: string | null;
  doctorName: string | null;
  doctorRegNo: string | null;
  payable: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  roundOffAmount: number;
  items: Array<{
    medicine_id: number;
    batch_id: number;
    name: string;
    batch_no: string;
    expiry_date: string;
    hsn_code: string | null;
    quantity: number;
    free_quantity: number;
    discount_percent: number;
    unit_price: number;
    mrp: number;
    gst_percent: number;
  }>;
}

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

export function getRegisteredDevice(): RegisteredDevice | null {
  const deviceId = getMeta('device_id');
  const deviceNoRaw = getMeta('device_no');
  if (!deviceId || !deviceNoRaw) return null;
  const deviceNo = Number(deviceNoRaw);
  if (!Number.isInteger(deviceNo) || deviceNo <= 0) return null;
  return { deviceId, deviceNo };
}

export function setRegisteredDevice(device: RegisteredDevice): void {
  setMeta('device_id', device.deviceId);
  setMeta('device_no', String(device.deviceNo));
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
  const device = getRegisteredDevice();

  if (!snapshotAt || !storeRaw || !userRaw || !accountRaw) {
    return {
      hasSnapshot: false,
      storeName: null,
      userName: null,
      canSellBelowCost: false,
      deviceNo: device?.deviceNo ?? null,
      snapshotAt: null,
      lastOnlineCheckAt,
      medicineCount: 0,
      batchCount: 0,
      billingLockedReason: 'no_snapshot',
    };
  }

  const store = JSON.parse(storeRaw) as { name?: string };
  const user = JSON.parse(userRaw) as {
    name?: string;
    canBill?: boolean;
    canSellBelowCost?: boolean;
  };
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
    canSellBelowCost: Boolean(user.canSellBelowCost),
    deviceNo: device?.deviceNo ?? null,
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

export function searchOfflineCustomers(query: string): SnapshotCustomer[] {
  const db = getDb();
  const trimmed = query.trim();
  if (!trimmed) {
    return db
      .prepare(
        'SELECT id, name, phone, credit_balance, credit_limit FROM customers ORDER BY name ASC LIMIT 30',
      )
      .all() as SnapshotCustomer[];
  }
  return db
    .prepare(
      `SELECT id, name, phone, credit_balance, credit_limit
       FROM customers
       WHERE name LIKE ? OR phone LIKE ?
       ORDER BY name ASC
       LIMIT 30`,
    )
    .all(`%${trimmed}%`, `%${trimmed}%`) as SnapshotCustomer[];
}

export function saveOfflineBillTransaction(
  input: SaveOfflineBillInput,
): SavedOfflineBillResult {
  const summary = getOfflineSnapshotSummary();
  if (summary.billingLockedReason === 'no_snapshot') {
    throw new Error('Open RxSync once with internet to get started.');
  }
  if (summary.billingLockedReason !== null) {
    throw new Error('Connect to the internet to continue.');
  }

  const device = getRegisteredDevice();
  if (!device) {
    throw new Error('Open RxSync once with internet to get started.');
  }

  if (input.items.length === 0) {
    throw new Error('Add at least one medicine to the bill.');
  }

  const db = getDb();
  const now = new Date();
  const soldAt = now.toISOString();
  const dateIst = todayKeyIST(now);
  const clientRequestId = crypto.randomUUID();

  const tx = db.transaction((): SavedOfflineBillResult => {
    let customerName: string | null = null;
    let customerBalance = 0;
    let customerCreditLimit: number | null = null;
    if (input.customerId !== null) {
      const cust = db
        .prepare(
          'SELECT id, name, credit_balance, credit_limit FROM customers WHERE id = ?',
        )
        .get(input.customerId) as
        | {
            id: number;
            name: string;
            credit_balance: number;
            credit_limit: number | null;
          }
        | undefined;
      if (!cust) {
        throw new Error('Selected customer was not found.');
      }
      customerName = cust.name;
      customerBalance = cust.credit_balance ?? 0;
      customerCreditLimit = cust.credit_limit ?? null;
    }

    const billLines: BillLineInput[] = [];
    const storedItems: StoredOutboxPayload['items'] = [];
    let anyRxRequired = false;

    for (const item of input.items) {
      const med = db
        .prepare('SELECT * FROM medicines WHERE id = ?')
        .get(item.medicineId) as
        | (Omit<SnapshotMedicine, 'prescription_required'> & {
            prescription_required: number;
          })
        | undefined;
      if (!med) {
        throw new Error(`Medicine #${item.medicineId} was not found.`);
      }

      if (med.prescription_required) {
        anyRxRequired = true;
      }

      const batch = db
        .prepare('SELECT * FROM batches WHERE id = ? AND medicine_id = ?')
        .get(item.batchId, item.medicineId) as SnapshotBatch | undefined;
      if (!batch) {
        throw new Error(
          `Batch #${item.batchId} was not found for ${med.name}.`,
        );
      }
      if (batch.expiry_date < dateIst) {
        throw new Error(
          `${med.name} (${batch.batch_no}) has expired and cannot be sold.`,
        );
      }

      const totalQty = item.quantity + item.freeQuantity;
      if (batch.quantity_on_hand < totalQty) {
        throw new Error(
          `Only ${batch.quantity_on_hand} left in batch ${batch.batch_no} for ${med.name}.`,
        );
      }

      const effectivePrice =
        item.unitPrice !== undefined
          ? item.unitPrice
          : capAtMrp(med.selling_price, batch.mrp);

      const rateCheck = validateLineRate({
        rate: effectivePrice,
        mrp: batch.mrp,
        discountPercent: item.discountPercent,
        purchasePrice: batch.purchase_price,
        canSellBelowCost: summary.canSellBelowCost,
      });
      if (!rateCheck.ok) {
        throw new Error(`${med.name}: ${rateCheck.reason}`);
      }

      db.prepare(
        'UPDATE batches SET quantity_on_hand = quantity_on_hand - ? WHERE id = ?',
      ).run(totalQty, batch.id);

      billLines.push({
        medicineId: med.id,
        batchId: batch.id,
        quantity: item.quantity,
        freeQuantity: item.freeQuantity,
        unitPrice: effectivePrice,
        mrp: batch.mrp > 0 ? batch.mrp : effectivePrice,
        discountPercent: item.discountPercent,
        gstPercent: med.gst_percent,
      });

      storedItems.push({
        medicine_id: med.id,
        batch_id: batch.id,
        name: med.name,
        batch_no: batch.batch_no,
        expiry_date: batch.expiry_date,
        hsn_code: med.hsn_code,
        quantity: item.quantity,
        free_quantity: item.freeQuantity,
        discount_percent: item.discountPercent,
        unit_price: effectivePrice,
        mrp: batch.mrp > 0 ? batch.mrp : effectivePrice,
        gst_percent: med.gst_percent,
      });
    }

    if (
      anyRxRequired &&
      (!input.prescriptionNote || input.prescriptionNote.trim() === '')
    ) {
      throw new Error(
        'A prescription note is required for prescription medicines.',
      );
    }

    const totals = calculateBillTotals(
      billLines,
      input.discountAmount,
      input.paymentMode,
      input.roundOff,
    );

    const amountPaid = Math.min(Math.max(0, input.amountPaid), totals.payable);
    const creditAmount = totals.payable - amountPaid;
    if (creditAmount > 0 && input.customerId === null) {
      throw new Error('Select a customer for Udhaar (credit) sales.');
    }
    if (
      creditAmount > 0 &&
      customerCreditLimit !== null &&
      customerBalance + creditAmount > customerCreditLimit
    ) {
      throw new Error(
        `Customer credit limit (₹${customerCreditLimit.toFixed(2)}) would be exceeded.`,
      );
    }
    if (input.cashPortion !== null && input.paymentMode !== 'upi') {
      throw new Error('Cash split is only valid for UPI payments.');
    }
    if (input.cashPortion !== null && input.cashPortion >= amountPaid) {
      throw new Error('Cash portion must be less than amount paid.');
    }

    const existingCounter = db
      .prepare('SELECT last_seq FROM daily_counters WHERE date_ist = ?')
      .get(dateIst) as { last_seq: number } | undefined;
    const nextSeq = (existingCounter?.last_seq ?? 0) + 1;
    db.prepare(
      'INSERT INTO daily_counters(date_ist, last_seq) VALUES (?, ?) ON CONFLICT(date_ist) DO UPDATE SET last_seq = excluded.last_seq',
    ).run(dateIst, nextSeq);

    const invoiceNo = formatOfflineInvoiceNo(device.deviceNo, dateIst, nextSeq);

    const payload: StoredOutboxPayload = {
      clientRequestId,
      soldAt,
      deviceId: device.deviceId,
      invoiceNo,
      customerId: input.customerId,
      customerName,
      discountAmount: totals.discountAmount,
      paymentMode: input.paymentMode,
      amountPaid,
      cashPortion: input.cashPortion,
      roundOff: input.roundOff,
      prescriptionNote: input.prescriptionNote,
      doctorName: input.doctorName,
      doctorRegNo: input.doctorRegNo,
      payable: totals.payable,
      subtotal: totals.subtotal,
      cgst: totals.cgst,
      sgst: totals.sgst,
      roundOffAmount: totals.roundOff,
      items: storedItems,
    };

    db.prepare(
      `INSERT INTO outbox (id, payload, created_at, attempts)
       VALUES (?, ?, ?, 0)`,
    ).run(clientRequestId, JSON.stringify(payload), soldAt);

    return {
      clientRequestId,
      invoiceNo,
      soldAt,
      payable: totals.payable,
      subtotal: totals.subtotal,
      cgst: totals.cgst,
      sgst: totals.sgst,
      roundOff: totals.roundOff,
    };
  });

  return tx();
}

export function listPendingOutboxBills(): OutboxBillSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT id, payload, created_at, attempts, last_error, rejected_reason
       FROM outbox
       WHERE sent_at IS NULL
       ORDER BY created_at ASC`,
    )
    .all() as Array<{
    id: string;
    payload: string;
    created_at: string;
    attempts: number;
    last_error: string | null;
    rejected_reason: string | null;
  }>;

  return rows.map((row) => {
    const parsed = JSON.parse(row.payload) as StoredOutboxPayload;
    return {
      id: row.id,
      invoiceNo: parsed.invoiceNo,
      soldAt: parsed.soldAt,
      payable: parsed.payable,
      paymentMode: parsed.paymentMode,
      customerName: parsed.customerName,
      itemCount: parsed.items.length,
      attempts: row.attempts,
      lastError: row.last_error,
      rejectedReason: row.rejected_reason,
      payloadJson: row.payload,
    };
  });
}

export function listSendableOutboxRows(): Array<{
  id: string;
  payload: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  rejectedReason: string | null;
  sentAt: string | null;
}> {
  return getDb()
    .prepare(
      `SELECT id, payload, created_at as createdAt, attempts, last_error as lastError,
              rejected_reason as rejectedReason, sent_at as sentAt
       FROM outbox
       WHERE sent_at IS NULL AND rejected_reason IS NULL
       ORDER BY created_at ASC`,
    )
    .all() as Array<{
    id: string;
    payload: string;
    createdAt: string;
    attempts: number;
    lastError: string | null;
    rejectedReason: string | null;
    sentAt: string | null;
  }>;
}

export function markOutboxSent(
  id: string,
  saleId: number,
  invoiceNo: string,
): void {
  getDb()
    .prepare(
      `UPDATE outbox
       SET sent_at = ?, server_sale_id = ?, server_invoice_no = ?, last_error = NULL
       WHERE id = ?`,
    )
    .run(new Date().toISOString(), saleId, invoiceNo, id);
}

export function markOutboxTransientError(
  id: string,
  errorMessage: string,
): void {
  getDb()
    .prepare(
      `UPDATE outbox
       SET attempts = attempts + 1, last_error = ?
       WHERE id = ?`,
    )
    .run(errorMessage, id);
}

export function markOutboxRejected(id: string, reason: string): void {
  getDb()
    .prepare(
      `UPDATE outbox
       SET attempts = attempts + 1, last_error = ?, rejected_reason = ?
       WHERE id = ?`,
    )
    .run(reason, reason, id);
}

export function getPrinterSettings(): PrinterSettings {
  const printerName = getMeta('printer_name');
  const rawPaper = getMeta('paper_size');
  const paperSize: ReceiptPaperSize = rawPaper === 'a4' ? 'a4' : '80mm';
  return { printerName, paperSize };
}

export function setPrinterSettings(settings: PrinterSettings): void {
  setMeta('printer_name', settings.printerName ?? '');
  setMeta('paper_size', settings.paperSize);
}

export function buildOutboxReceiptHtml(clientRequestId: string): string {
  const row = getDb()
    .prepare('SELECT payload FROM outbox WHERE id = ?')
    .get(clientRequestId) as { payload: string } | undefined;
  if (!row) {
    throw new Error('Bill not found on this computer.');
  }
  const storeRaw = getMeta('store_json');
  if (!storeRaw) {
    throw new Error('Store details are not available yet.');
  }
  const store = JSON.parse(storeRaw) as SnapshotStore;
  const payload = JSON.parse(row.payload) as StoredOutboxPayload;
  const { paperSize } = getPrinterSettings();

  return buildReceiptHtml(
    store,
    {
      invoiceNo: payload.invoiceNo,
      soldAt: payload.soldAt,
      paymentMode: payload.paymentMode,
      customerName: payload.customerName,
      subtotal: payload.subtotal,
      cgst: payload.cgst,
      sgst: payload.sgst,
      discountAmount: payload.discountAmount,
      roundOffAmount: payload.roundOffAmount,
      payable: payload.payable,
      items: payload.items,
    },
    paperSize,
  );
}
